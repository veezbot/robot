// VeezBot - veezbot.com
import type { AudioConfig } from '@veezbot/robot-lib';
import { LocalConfigService } from '../config/local-config.service';
import { CommandService } from '../command/command.service';
import { LogService } from '../log/log.service';
import { HealthRegistry } from '../health/health.registry';
import { FfmpegStream, StreamSpec } from '../stream/ffmpeg-stream';
import { rtspInput } from '../stream/rtsp';
import { rtspOrReport, type RtspUrl } from '../camera/rtsp-url';
import type { Component, RuntimeConfig } from '../lifecycle';

// Opus at 48 kHz stereo whatever the source: what WebRTC plays (an IP camera sends 8 kHz G.711, a sound card varies).
// async=1: stretches or pads to the timestamps, a source's clock drift never builds into a delay.
const publish = (whipUrl: string, token: string) =>
  ['-af', 'aresample=async=1', '-ar', '48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '64k', '-application', 'lowdelay',
    '-authorization', token, '-f', 'whip', whipUrl];

const alsaSpec = (alsaDevice: string, whipUrl: string, token: string): StreamSpec => ({
  ffmpegArgs: ['-nostats', '-progress', 'pipe:1', '-f', 'alsa', '-ar', '48000', '-ac', '2', '-i', alsaDevice,
    ...publish(whipUrl, token)],
});

const rtspSpec = (rtspUrl: string, whipUrl: string, token: string): StreamSpec => ({
  ffmpegArgs: ['-nostats', '-progress', 'pipe:1', ...rtspInput(rtspUrl), '-map', '0:a:0', '-vn', ...publish(whipUrl, token)],
});

export class AudioService implements Component {
  readonly name = 'audio';
  private readonly stream: FfmpegStream;

  constructor(
    private readonly localConfig: LocalConfigService,
    private readonly rtsp: RtspUrl,
    command: CommandService,
    private readonly health: HealthRegistry,
    private readonly log: LogService,
  ) {
    this.stream = new FfmpegStream(command, log, localConfig.mock);
    this.stream.error.register((message) => health.set(this.name, message));
  }

  async start(config: RuntimeConfig): Promise<void> {
    this.health.set(this.name, null);
    const audio = config.config.audio;
    if (!audio) {
      this.log.info('No audio configured, not started');
      return;
    }
    const spec = await this.spec(audio, config.audioWhipUrl);
    if (!spec) return;
    this.log.info(`Source: ${audio.source ?? 'alsa'}`);
    await this.stream.start(spec);
  }

  stop(): Promise<void> {
    return this.stream.stop();
  }

  /** `null`: nothing to publish, the reason reported as the component's problem. */
  private async spec(audio: AudioConfig, whipUrl: string): Promise<StreamSpec | null> {
    const token = this.localConfig.token;
    if (audio.source !== 'rtsp') return alsaSpec(audio.alsaDevice, whipUrl, token);
    const url = await rtspOrReport(this.rtsp, this.name, this.health, this.log);
    return url ? rtspSpec(url, whipUrl, token) : null;
  }
}
