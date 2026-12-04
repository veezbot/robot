// VeezBot - veezbot.com
import { spawn, spawnSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { IdentifySignals } from '@veezbot/robot-lib';
import { OnvifCamera } from '../camera/onvif-camera';

const SPEAK_TIMEOUT_MS = 10_000;
const NOD_MS = 700;
const BLINK_MS = 10_000;
/** The board's green activity LED: every Pi has one (`led0` before Bookworm), no wiring, no speaker needed. */
const LED_DIRS = ['/sys/class/leds/ACT', '/sys/class/leds/led0'];

const ledDir = () => LED_DIRS.find((dir) => existsSync(join(dir, 'trigger')));
const hasVoice = () => spawnSync('which', ['espeak-ng']).status === 0 && spawnSync('aplay', ['-l']).stdout?.toString().includes('card ');

/**
 * What the robot can show before any server config: its board LED, its voice (espeak-ng on a sound card: whether a
 * speaker is plugged in can't be known) and a nod of its ONVIF PTZ camera.
 */
export function identifySignals(onvif: string | null): IdentifySignals {
  return { light: Boolean(ledDir()), voice: hasVoice(), camera: Boolean(onvif) };
}

/** Shows which robot this is, with every signal it has; returns them at once, the signals run on. */
export function identify(fingerprint: string, onvif: string | null): IdentifySignals {
  const signals = identifySignals(onvif);
  if (signals.light) blink(ledDir()!);
  if (signals.voice) speak(`Veezbot here. ${spell(fingerprint)}`);
  if (signals.camera) void nod(onvif!);
  return signals;
}

/** `veezbot-16F5` → `1. 6. F. 5.`: its four characters one by one, as the web shows them. */
function spell(fingerprint: string): string {
  return fingerprint.replace(/^veezbot-/i, '').split('').join('. ');
}

function blink(dir: string): void {
  try {
    const previous = /\[([^\]]+)\]/.exec(readFileSync(join(dir, 'trigger'), 'utf-8'))?.[1] ?? 'mmc0';
    writeFileSync(join(dir, 'trigger'), 'timer');
    writeFileSync(join(dir, 'delay_on'), '80');
    writeFileSync(join(dir, 'delay_off'), '80');
    setTimeout(() => { try { writeFileSync(join(dir, 'trigger'), previous); } catch { /* left blinking until reboot */ } }, BLINK_MS);
  } catch { /* not root (the CLI without sudo) */ }
}

function speak(text: string): void {
  // Text through stdin, never as an argument (see ChatService).
  const proc = spawn('espeak-ng', ['-s', '130', '--stdin'], { stdio: ['pipe', 'ignore', 'ignore'] });
  const timer = setTimeout(() => proc.kill(), SPEAK_TIMEOUT_MS);
  proc.stdin.on('error', () => {});
  proc.stdin.end(text);
  proc.on('error', () => clearTimeout(timer));
  proc.on('close', () => clearTimeout(timer));
}

async function nod(onvif: string): Promise<void> {
  const camera = new OnvifCamera(onvif);
  const pause = () => new Promise((resolve) => setTimeout(resolve, NOD_MS));
  try {
    if (!(await camera.connect()).includes('pan')) return;
    await camera.move({ pan: 0.6 });
    await pause();
    await camera.move({ pan: -0.6 });
    await pause();
    await camera.stop();
  } catch {
    await camera.stop().catch(() => {});
  }
}
