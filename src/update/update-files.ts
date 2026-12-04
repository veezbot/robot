// VeezBot - veezbot.com
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { UpdateResult } from '@veezbot/robot-lib';

// The contract with scripts/pi/veezbot (the updater): same paths, read and written on both sides.
export const VEEZBOT_HOME  = process.env.VEEZBOT_HOME ?? '/opt/veezbot';
export const VEEZBOT_CLI   = process.env.VEEZBOT_CLI ?? '/usr/local/bin/veezbot';
const RESULT_FILE          = join(VEEZBOT_HOME, 'last-update.json');
const REPORTED_RESULT_FILE = join(VEEZBOT_HOME, 'last-update.reported.json');
/** The updater waits for this file (newer than its restart, with the new version) to call an update healthy. */
const CONNECTED_FILE       = join(VEEZBOT_HOME, 'run', 'connected');
/** The output of an updater started detached (Docker): no journal keeps it. */
export const UPDATE_LOG    = join(VEEZBOT_HOME, 'run', 'update.log');

/** The last update's outcome, until a connection reported it. */
export function readPendingResult(): UpdateResult | undefined {
  try {
    return existsSync(RESULT_FILE) ? JSON.parse(readFileSync(RESULT_FILE, 'utf-8')) as UpdateResult : undefined;
  } catch {
    return undefined;
  }
}

export function markResultReported(): void {
  try { if (existsSync(RESULT_FILE)) renameSync(RESULT_FILE, REPORTED_RESULT_FILE); } catch { /* reported again next time */ }
}

/** The last version that reached the server, and when (`<version> <ISO date>`). */
export function readConnectedMarker(): { version: string; at: string } | null {
  try {
    const [version, at] = readFileSync(CONNECTED_FILE, 'utf-8').trim().split(' ');
    return version && at ? { version, at } : null;
  } catch {
    return null;
  }
}

export function writeConnectedMarker(version: string): void {
  try {
    mkdirSync(join(VEEZBOT_HOME, 'run'), { recursive: true });
    writeFileSync(CONNECTED_FILE, `${version} ${new Date().toISOString()}\n`);
  } catch { /* not installed by install.sh (dev deploy): no updater to tell */ }
}
