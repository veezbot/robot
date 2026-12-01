// VeezBot - veezbot.com
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { LogService } from '../log/log.service';

// Raspberry Pi OS Bookworm and later mount the FAT partition a PC sees at /boot/firmware; /boot is the root filesystem.
// Both are read, the SD card's file last so a token written from a PC wins; install.sh writes to it when it exists.
const CONFIG_PATHS = process.env.VEEZBOT_CONFIG_PATH
  ? [process.env.VEEZBOT_CONFIG_PATH]
  : [join('/boot', 'veezbot.config.json'), join('/boot', 'firmware', 'veezbot.config.json')];

interface ConfigFile {
  token?: string;
  serverUrl?: string;
  rtspUrl?: string;
  onvif?: string;
}

function required(envKey: string, fileValue: string | undefined, label: string): string {
  const value = process.env[envKey] ?? fileValue;
  if (!value) throw new Error(`Missing config: ${label}`);
  return value;
}

/** Env + /boot/veezbot.config.json + /boot/firmware/veezbot.config.json, read once at boot. Reads no child process: safe before the GPIO init. */
export class LocalConfigService {
  readonly token: string;
  readonly serverUrl: string;
  /** No hardware: mock GPIO, no stream publisher. */
  readonly mock: boolean;
  /** The `rtsp` source when set (a Frigate / go2rtc restream, a camera without ONVIF). Local only: it may hold credentials. */
  readonly rtspUrl: string | null;
  /** The IP camera, `http://user:password@host:port` (ONVIF): its PTZ, and its stream without `rtspUrl`. Local only. */
  readonly onvifUrl: string | null;

  constructor(private readonly log: LogService) {
    const file = this.loadFile();
    this.token     = required('TOKEN', file.token, 'token (env: TOKEN, file: token)');
    this.serverUrl = required('SERVER_URL', file.serverUrl, 'serverUrl (env: SERVER_URL, file: serverUrl)');
    this.mock      = process.env['MOCK'] === 'true';
    this.rtspUrl   = process.env['RTSP_URL'] ?? file.rtspUrl ?? null;
    this.onvifUrl  = process.env['ONVIF_URL'] ?? file.onvif ?? null;
    const set = (v: string | null) => (v ? 'set' : 'none');
    this.log.info(`serverUrl=${this.serverUrl} rtsp=${set(this.rtspUrl)} onvif=${set(this.onvifUrl)}${this.mock ? ' (mock)' : ''}`);
  }

  private loadFile(): ConfigFile {
    let config: ConfigFile = {};
    for (const path of CONFIG_PATHS) {
      if (!existsSync(path)) continue;
      try {
        config = { ...config, ...(JSON.parse(readFileSync(path, 'utf-8')) as ConfigFile) };
      } catch (e) {
        throw new Error(`Invalid config file ${path}: ${(e as Error).message}`);
      }
      this.log.info(`Loaded from ${path}`);
    }
    return config;
  }
}
