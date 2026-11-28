// VeezBot - veezbot.com
import { RobotControlEvent, RobotPinOutputPayloadSchema, type PinCommand, type RobotPinOutputPayload } from '@veezbot/robot-lib';
import { LogService } from '../log/log.service';
import { HealthRegistry } from '../health/health.registry';
import { SocketService } from '../socket/socket.service';
import type { Component, RuntimeConfig } from '../lifecycle';
import { Pin } from './pin';
import { gpioAvailable } from './gpio-factory';
import { PtzService } from '../ptz/ptz.service';
import { Notifier } from '../notifier';
import type { ControlLinkService } from '../rtc/control-link.service';

/**
 * Like a radio receiver: the server repeats the pin frame every 100 ms even when nothing moves, so five missed in a row
 * mean the link (or the driver behind it) is gone and the outputs go back to rest.
 */
const FAILSAFE_MS = 500;

export class ControlService implements Component {
  readonly name = 'control';

  private readonly pins = new Map<number, Pin>();
  private readonly rejected = new Set<string>();
  private active   = false;
  private failsafe: NodeJS.Timeout | null = null;
  private tripped  = false;
  private hasOutputs = false;

  /** The failsafe tripped (true) or the frames came back (false): the drivers see it on the video. */
  readonly failsafeChanged = new Notifier<boolean>();

  constructor(
    socket: SocketService,
    link: ControlLinkService,
    private readonly ptz: PtzService,
    private readonly health: HealthRegistry,
    private readonly log: LogService,
  ) {
    // The same frames over UDP (the data channel, when open) or the socket.
    socket.handle(RobotControlEvent.Pins, RobotPinOutputPayloadSchema, (frame) => this.onFrame(frame));
    link.frame.register((frame) => this.onFrame(frame));
  }

  /**
   * A pin frame. Re-arms the failsafe itself, not the socket's ping: a server that is up but no longer sends commands
   * must stop the robot too.
   */
  private onFrame({ pins, ptz }: RobotPinOutputPayload) {
    if (!this.active) return;
    this.armFailsafe();
    this.setTripped(false);
    this.apply(pins);
    if (ptz) this.ptz.apply(ptz);
  }

  async start(config: RuntimeConfig): Promise<void> {
    this.pins.clear();
    this.rejected.clear();
    const pinConfigs = config.config.pins ?? [];
    // Reported, not thrown: a robot without GPIO (camera only, not a Pi) still streams; its pin commands are rejected.
    if (pinConfigs.length && !gpioAvailable()) {
      const message = `${pinConfigs.length} pins configured but no GPIO on this robot`;
      this.log.warn(message);
      this.health.set(this.name, message);
    }
    for (const pinConfig of gpioAvailable() ? pinConfigs : []) {
      const pin = new Pin(pinConfig);
      pin.rest();
      this.pins.set(pinConfig.pin, pin);
    }
    this.ptz.start(config.config.ptz ?? [], config.config.ptzOneAxis ?? false);
    // Nothing to drive (camera only): a failsafe would only be noise.
    this.hasOutputs = this.pins.size > 0 || (config.config.ptz?.length ?? 0) > 0;
    this.active = true;
    // Armed now, not on the first frame: a link that dies right after the wake still brings the pins back to rest.
    this.armFailsafe();
    this.log.info(`Started, pins: ${[...this.pins].map(([n, p]) => `${n}(${p.op})`).join(', ') || 'none'}`);
  }

  async stop(): Promise<void> {
    this.active = false;
    this.clearFailsafe();
    this.setTripped(false);
    this.rest();
    this.ptz.stop();
    this.log.info('Stopped');
  }

  /** Link lost: outputs to rest now, without waiting for the failsafe. Stays active for when the link comes back. */
  halt() {
    if (!this.active) return;
    this.clearFailsafe();
    this.rest();
    this.log.info('Halted (link lost)');
  }

  private apply(commands: PinCommand[]) {
    if (!this.active) return;
    for (const cmd of commands) {
      const pin = this.pins.get(cmd.pin);
      // Only the configured pins, with their configured op: the server never drives an arbitrary GPIO.
      if (!pin || pin.op !== cmd.op) {
        const key = `${cmd.pin}:${cmd.op}`;
        if (!this.rejected.has(key)) { this.rejected.add(key); this.log.warn(`Rejected command for unconfigured pin ${key}`); }
        continue;
      }
      pin.apply(cmd);
    }
  }

  private armFailsafe() {
    this.clearFailsafe();
    this.failsafe = setTimeout(() => {
      this.failsafe = null;
      this.log.warn('Failsafe triggered: outputs back to rest');
      this.rest();
      if (this.hasOutputs) this.setTripped(true);
    }, FAILSAFE_MS);
  }

  get inFailsafe(): boolean {
    return this.tripped;
  }

  private setTripped(tripped: boolean) {
    if (this.tripped === tripped) return;
    this.tripped = tripped;
    if (!tripped) this.log.info('Failsafe cleared: frames back');
    this.failsafeChanged.emit(tripped);
  }

  private clearFailsafe() {
    if (this.failsafe) { clearTimeout(this.failsafe); this.failsafe = null; }
  }

  private rest() {
    this.ptz.rest();
    for (const [n, pin] of this.pins) {
      try { pin.rest(); } catch (e) { this.log.error(`Pin ${n} rest failed: ${String(e)}`); }
    }
  }
}
