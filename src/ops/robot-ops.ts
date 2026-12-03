// VeezBot - veezbot.com
import { implement, OpHandler, RobotCameraDiscoverOp, RobotCameraProbeOp, RobotConfigSetOp, RobotStatusOp } from '@veezbot/robot-lib';
import { CONFIG_ENV, effectiveValue, LocalConfigKey, mergeConfigFiles, readConfigFiles, writeConfigFile } from '../config/config-file';
import { readConnectedMarker } from '../update/update-files';
import { RUNTIME } from '../runtime';
import { VERSION } from '../version';
import { readIdentity } from '../identity/identity';
import { probeCamera } from '../camera/camera-probe';
import { discoverCameras } from '../camera/ws-discovery';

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
        env:        Object.values(CONFIG_ENV).filter((name) => process.env[name] !== undefined),
        serverUrl:  effectiveValue('serverUrl', file) ?? null,
        rtspUrlSet: isSet('rtspUrl'),
        onvifSet:   isSet('onvif'),
      },
      identity:       identityStatus(effectiveValue('identityKey', file)),
      lastConnection: readConnectedMarker(),
    };
  }),

  implement(RobotConfigSetOp, async (input) => writeConfigFile(input)),

  implement(RobotCameraProbeOp, async (input) => probeCamera(input)),

  implement(RobotCameraDiscoverOp, async () => ({ cameras: await discoverCameras() })),
];
