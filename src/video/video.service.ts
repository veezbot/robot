// VeezBot - veezbot.com
import type { VideoSource } from '@veezbot/robot-lib';
import { LocalConfigService } from '../config/local-config.service';
import { CommandService } from '../command/command.service';
import { LogService } from '../log/log.service';
import { HealthRegistry } from '../health/health.registry';
import { FfmpegStream, StreamSpec } from '../stream/ffmpeg-stream';
import { rtspInput } from '../stream/rtsp';
import { rtspOrReport, type RtspUrl } from '../camera/rtsp-url';
import type { Component, RuntimeConfig } from '../lifecycle';

const FPS = '30';
// A keyframe every 0.5 s: a new viewer can only start decoding on one (rpicam does not make one on demand).
const KEYFRAME_INTERVAL = String(Number(FPS) / 2);

const publish = (whipUrl: string, token: string) =>
  ['-c:v', 'copy', '-map', '0:v:0', '-bsf:v', 'extract_extradata', '-authorization', token, '-f', 'whip', whipUrl];

const rpicamSpec = (whipUrl: string, token: string): StreamSpec => ({
  source: {
    bin: 'rpicam-vid',
    args: ['-t', '0', '--codec', 'h264', '--width', '1296', '--height', '972', '--framerate', FPS, '--bitrate', '3000000',
      '--low-latency', '--profile', 'baseline', '--inline', '--intra', KEYFRAME_INTERVAL, '--flush', '-o', '-'],
  },
  ffmpegArgs: ['-nostats', '-progress', 'pipe:1', '-fflags', 'nobuffer+genpts+discardcorrupt', '-f', 'h264', '-r', FPS,
    '-i', '-', '-ts_buffer_size', '2000000', ...publish(whipUrl, token)],
});

// Copied as is: the camera's H.264 (WebRTC has no H.265) and its keyframe interval, which only the camera sets.
const rtspSpec = (rtspUrl: string, whipUrl: string, token: string): StreamSpec => ({
  ffmpegArgs: ['-nostats', '-progress', 'pipe:1', ...rtspInput(rtspUrl), ...publish(whipUrl, token)],
});

export class VideoService implements Component {
  readonly name = 'video';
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
    const source: VideoSource = config.config.video?.source ?? 'rpicam';
    this.health.set(this.name, null);
    const spec = await this.spec(source, config.videoWhipUrl);
    if (!spec) return;
    this.log.info(`Source: ${source}`);
    await this.stream.start(spec);
  }

  stop(): Promise<void> {
    return this.stream.stop();
  }

  /** `null`: nothing to publish, the reason (if any) reported as the component's problem. */
  private async spec(source: VideoSource, whipUrl: string): Promise<StreamSpec | null> {
    const token = this.localConfig.token;
    switch (source) {
      case 'rpicam':
        return rpicamSpec(whipUrl, token);
      case 'rtsp': {
        const url = await rtspOrReport(this.rtsp, this.name, this.health, this.log);
        return url ? rtspSpec(url, whipUrl, token) : null;
      }
      case 'none':
        this.log.info('No video configured, not started');
        return null;
    }
  }
}
