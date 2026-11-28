// VeezBot - veezbot.com
import { RobotTelemetryEvent, type RobotFailsafeReport, type RobotPtzReport, type RobotTelemetryData } from '@veezbot/robot-lib';
import type { PtzService } from '../ptz/ptz.service';
import type { ControlService } from '../control/control.service';
import { SocketService } from '../socket/socket.service';
import { StateService } from '../state/state.service';
import { LogService } from '../log/log.service';
import type { BatteryReader } from './battery';
import { createCpuLoadSampler, readNetworkQuality, readRamUsed, readSocTemp, readUptime } from './system';

const INTERVAL_MS = 2_000;

export class TelemetryService {
  private interval: NodeJS.Timeout | null = null;
  private readonly cpuLoad = createCpuLoadSampler();

  constructor(
    private readonly socket: SocketService,
    private readonly state: StateService,
    private readonly battery: BatteryReader | null,
    private readonly ptz: Pick<PtzService, 'position' | 'moved' | 'presets'>,
    private readonly control: Pick<ControlService, 'inFailsafe' | 'failsafeChanged'>,
    private readonly log: LogService,
  ) {
    socket.connected.register(()    => this.start());
    socket.disconnected.register(() => this.stop());
    state.statusChanged.register(() => { if (this.interval) this.tick(); });
    ptz.moved.register((position) => {
      const report: RobotPtzReport = { ptz: position };
      if (this.interval) socket.emit(RobotTelemetryEvent.Ptz, report);
    });
    // At once, not with the next push: the drivers see it on the video while it lasts.
    control.failsafeChanged.register((failsafe) => {
      const report: RobotFailsafeReport = { failsafe };
      if (this.interval) socket.emit(RobotTelemetryEvent.Failsafe, report);
    });
  }

  private async push() {
    const [battery, ptz] = await Promise.all([this.battery?.() ?? null, this.ptz.position()]);
    const payload: RobotTelemetryData = {
      status:         this.state.status,
      errors:         this.state.errors,
      cpuLoad:        this.cpuLoad(),
      socTemp:        readSocTemp(),
      ramUsed:        readRamUsed(),
      uptime:         readUptime(),
      networkQuality: readNetworkQuality(),
      battery,
      ptz,
      ptzPresets:     this.ptz.presets,
      failsafe:       this.control.inFailsafe,
    };
    this.socket.emit(RobotTelemetryEvent.Push, payload);
  }

  private tick() {
    this.push().catch((e) => this.log.error(`Push failed: ${String(e)}`));
  }

  private start() {
    this.stop();
    this.interval = setInterval(() => this.tick(), INTERVAL_MS);
    this.tick();
  }

  private stop() {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
  }
}
