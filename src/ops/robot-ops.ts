// VeezBot - veezbot.com
import { existsSync, rmSync } from 'fs';
import {
  implement, OpError, OpErrorCode, OpHandler, RobotCameraDiscoverOp, RobotCameraProbeOp, RobotConfigSetOp, RobotIdentityResetOp,
  RobotLogsOp, RobotMaintenanceLeaveOp, RobotPinSetOp, RobotResetOp, RobotStatusOp, RobotWifiAddOp, RobotWifiScanOp,
} from '@veezbot/robot-lib';
import { CONFIG_ENV, effectiveServerUrl, effectiveValue, LocalConfigKey, mergeConfigFiles, readConfigFiles, writeConfigFile } from '../config/config-file';
import { readConnectedMarker } from '../update/update-files';
import { RUNTIME } from '../runtime';
import { VERSION } from '../version';
import { IDENTITY_FILE, readIdentity } from '../identity/identity';
import { recentLogs } from '../log/log.service';
import { clearMarker } from '../maintenance/maintenance-files';
import { runningMaintenance } from '../maintenance/maintenance.service';
import { runningWifi } from '../wifi/wifi.service';
import { hotspotActive, saveNetwork, scan, wifiManaged } from '../wifi/nmcli';
import { probeCamera } from '../camera/camera-probe';
import { discoverCameras } from '../camera/ws-discovery';
import { pinSet, writePin } from '../local-page/pin';

/** The generated key file and the configured key: what a new identity, or a reset, removes. */
function removeIdentity(): string[] {
  if (process.env[CONFIG_ENV.identityKey]) {
    throw new OpError(OpErrorCode.InvalidInput, `The identity comes from ${CONFIG_ENV.identityKey}`, 'Remove it from the environment (the compose file), then restart');
  }
  const removed = writeConfigFile({ identityKey: null }).changed.map(String);
  if (existsSync(IDENTITY_FILE)) { rmSync(IDENTITY_FILE); removed.push(IDENTITY_FILE); }
  return removed;
}

function identityStatus(configured: string | undefined) {
  const identity = readIdentity(configured);
  return identity && { publicKey: identity.publicKey, fingerprint: identity.fingerprint, source: identity.source };
}

/** The handlers of every `runsOn: 'robot'` op: the CLI runs them here, other entry points will relay to them. */
export const ROBOT_OP_HANDLERS: OpHandler<any, any>[] = [
  implement(RobotStatusOp, async () => {
    const reads = readConfigFiles();
    const file  = mergeConfigFiles(reads);
    const isSet = (key: LocalConfigKey) => Boolean(effectiveValue(key, file));
    return {
      version: VERSION,
      runtime: RUNTIME,
      config:  {
        files:      reads.map(({ path, state }) => ({ path, state })),
        env:        Object.values(CONFIG_ENV).filter((name) => Boolean(process.env[name])),
        serverUrl:  effectiveServerUrl(file),
        rtspUrlSet: isSet('rtspUrl'),
        onvifSet:   isSet('onvif'),
      },
      identity:       identityStatus(effectiveValue('identityKey', file)),
      lastConnection: readConnectedMarker(),
      localPagePin:   pinSet(),
      maintenanceJumperInPlace: runningMaintenance()?.state.jumperInPlace ?? false,
    };
  }),

  implement(RobotConfigSetOp, async (input) => writeConfigFile(input)),

  implement(RobotCameraProbeOp, async (input) => probeCamera(input)),

  implement(RobotCameraDiscoverOp, async () => ({ cameras: await discoverCameras() })),

  implement(RobotMaintenanceLeaveOp, async () => {
    // From the CLI (no running app here): only the marker that would reopen a window at the next start.
    const maintenance = runningMaintenance();
    if (maintenance) maintenance.leave(); else clearMarker();
    return { left: true };
  }),

  implement(RobotIdentityResetOp, async () => ({ removed: removeIdentity() })),

  implement(RobotResetOp, async () => {
    const removed = removeIdentity();
    const others = (Object.keys(CONFIG_ENV) as LocalConfigKey[]).filter((key) => key !== 'identityKey');
    removed.push(...writeConfigFile(Object.fromEntries(others.map((key) => [key, null]))).changed);
    if (clearMarker()) removed.push('maintenance');
    if (pinSet()) { writePin(null); removed.push('local page PIN'); }
    return { removed };
  }),

  implement(RobotPinSetOp, async ({ pin }) => ({ set: writePin(pin) })),

  implement(RobotLogsOp, async ({ lines }) => ({ lines: recentLogs(lines) })),

  implement(RobotWifiScanOp, async () => {
    requireWifi();
    // Asked to NetworkManager, not the service's state: the hotspot may have been stopped from outside.
    const hotspot = await hotspotActive();
    return { networks: hotspot ? runningWifi()?.seen ?? [] : await scan() };
  }),

  implement(RobotWifiAddOp, async ({ ssid, password }) => {
    requireWifi();
    await saveNetwork(ssid, password);
    const wifi = runningWifi();
    if (!wifi || !(await hotspotActive())) return { status: 'saved' as const };
    // After the answer: the hotspot this request came through goes down.
    setTimeout(() => void wifi.join(ssid), 1_000);
    return { status: 'joining' as const };
  }),
];

function requireWifi(): void {
  if (!wifiManaged()) throw new OpError(OpErrorCode.InvalidInput, 'The Wi-Fi of this system is not managed by the robot', 'Set it up on the host (no NetworkManager, or a container)');
}
