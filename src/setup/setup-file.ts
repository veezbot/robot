// VeezBot - veezbot.com
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { SETUP_FILE, SetupFileSchema, type SetupFile } from '@veezbot/robot-lib';
import { configPaths, writeConfigFile } from '../config/config-file';
import { VEEZBOT_HOME } from '../update/update-files';
import { LogService } from '../log/log.service';

/** Off the SD card's FAT partition: presented once online, removed once the server answered for it. */
const TOKEN_FILE = join(VEEZBOT_HOME, 'pairing-token');

/**
 * The setup file put on the SD card (prepared on veezbot.com): its server and camera go into the local config, its
 * pairing token aside, and it is deleted. Read before the local config, so they apply on this very start. Its Wi-Fi is
 * returned, for NetworkManager. An unreadable file is renamed `.invalid`, never read again.
 */
export function applySetupFile(log: LogService): SetupFile['wifi'] | null {
  for (const dir of new Set(configPaths().map((path) => dirname(path)))) {
    const path = join(dir, SETUP_FILE);
    if (!existsSync(path)) continue;
    let setup: SetupFile | null = null;
    let problem = '';
    try {
      const parsed = SetupFileSchema.safeParse(JSON.parse(readFileSync(path, 'utf-8')));
      if (parsed.success) setup = parsed.data;
      else problem = parsed.error.issues.map((i) => `${i.path.join('.') || 'file'}: ${i.message}`).join('; ');
    } catch (e) {
      problem = (e as Error).message;
    }
    if (!setup) {
      log.error(`${path} is not a valid setup file (${problem}): renamed ${SETUP_FILE}.invalid`);
      renameSync(path, `${path}.invalid`);
      continue;
    }
    const { changed } = writeConfigFile({ serverUrl: setup.serverUrl, rtspUrl: setup.rtspUrl, onvif: setup.onvif });
    if (setup.pairingToken) writePairingToken(setup.pairingToken);
    rmSync(path, { force: true });
    log.info(`Setup file applied and removed: ${[...changed, setup.pairingToken && 'pairing token', setup.wifi && `Wi-Fi ${setup.wifi.ssid}`].filter(Boolean).join(', ') || 'nothing'}`);
    return setup.wifi ?? null;
  }
  return null;
}

export function readPairingToken(): string | null {
  try { return readFileSync(TOKEN_FILE, 'utf-8').trim() || null; } catch { return null; }
}

function writePairingToken(token: string): void {
  mkdirSync(dirname(TOKEN_FILE), { recursive: true });
  writeFileSync(TOKEN_FILE, `${token}\n`, { mode: 0o600 });
}

export function clearPairingToken(): void {
  rmSync(TOKEN_FILE, { force: true });
}
