// VeezBot - veezbot.com
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { configPaths } from '../config/config-file';
import { VEEZBOT_HOME } from '../update/update-files';

export type MaintenanceTrigger = 'env' | 'jumper' | 'file' | 'held';
type MarkedTrigger = Extract<MaintenanceTrigger, 'file' | 'held'>;

/** Maintenance entered by the SD card file or a held jumper: kept across the restarts its own changes cause. */
const MARKER = join(VEEZBOT_HOME, 'maintenance');
/** An empty file put on the SD card from a PC, next to veezbot.config.json; consumed on entry. */
export const MAINTENANCE_TRIGGER_FILE = 'veezbot-maintenance';

/** True when a trigger file was there (now removed). */
export function consumeTriggerFile(): boolean {
  let found = false;
  for (const dir of new Set(configPaths().map((path) => dirname(path)))) {
    const path = join(dir, MAINTENANCE_TRIGGER_FILE);
    if (!existsSync(path)) continue;
    rmSync(path, { force: true });
    found = true;
  }
  return found;
}

export function readMarker(): MarkedTrigger | null {
  try {
    const trigger = readFileSync(MARKER, 'utf-8').trim();
    return trigger === 'held' ? 'held' : 'file';
  } catch {
    return null;
  }
}

export function writeMarker(trigger: MarkedTrigger): void {
  mkdirSync(dirname(MARKER), { recursive: true });
  writeFileSync(MARKER, `${trigger}
`);
}

/** True when there was one. */
export function clearMarker(): boolean {
  if (!existsSync(MARKER)) return false;
  rmSync(MARKER, { force: true });
  return true;
}
