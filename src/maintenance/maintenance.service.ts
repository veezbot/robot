// VeezBot - veezbot.com
import { MAINTENANCE_GPIO } from '@veezbot/robot-lib';
import { gpioAvailable, openInputPin, type GpioInput } from '../control/gpio-factory';
import { LogService } from '../log/log.service';
import { Notifier } from '../notifier';
import { consumeTriggerFile, readMarker, writeMarker, type MaintenanceTrigger } from './maintenance-files';

/** A jumper shorted this long while running enters maintenance without a restart (a screwdriver's tip will do). */
const HOLD_MS = 3_000;
const POLL_MS = 200;

export interface MaintenanceState {
  active:  boolean;
  trigger: MaintenanceTrigger | null;
}

/**
 * Physical presence, proven on the robot itself: GPIO 26 shorted to GND (at boot, or held 3 s), an empty
 * `veezbot-maintenance` file on the SD card, or MAINTENANCE=1 (Docker). In maintenance the local page offers every op.
 */
export class MaintenanceService {
  private current: MaintenanceState = { active: false, trigger: null };
  private poll: NodeJS.Timeout | null = null;
  readonly changed = new Notifier<MaintenanceState>();

  constructor(private readonly jumperEnabled: boolean, private readonly log: LogService) {}

  get state(): MaintenanceState {
    return this.current;
  }

  /** After initGpio, before any pin is driven. */
  start(): void {
    const jumper = this.openJumper();
    const trigger = this.bootTrigger(jumper);
    if (trigger) this.enter(trigger);
    else if (jumper) this.watch(jumper);
  }

  stop(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  private bootTrigger(jumper: GpioInput | null): MaintenanceTrigger | null {
    if (['1', 'true'].includes(process.env.MAINTENANCE ?? '')) return 'env';
    if (consumeTriggerFile()) { writeMarker('file'); return 'file'; }
    if (jumper?.digitalRead() === 0) return 'jumper';
    return readMarker();
  }

  private openJumper(): GpioInput | null {
    if (!this.jumperEnabled) { this.log.info('Maintenance jumper off (maintenanceJumper: off)'); return null; }
    if (!gpioAvailable()) return null;
    try {
      return openInputPin(MAINTENANCE_GPIO);
    } catch (e) {
      this.log.warn(`Maintenance jumper unreadable on GPIO ${MAINTENANCE_GPIO}: ${(e as Error).message}`);
      return null;
    }
  }

  private watch(jumper: GpioInput): void {
    this.log.info(`Maintenance jumper watched: GPIO ${MAINTENANCE_GPIO} (header pin 37) to GND (pin 39), ${HOLD_MS / 1000} s`);
    let shortedSince: number | null = null;
    this.poll = setInterval(() => {
      if (jumper.digitalRead() !== 0) { shortedSince = null; return; }
      shortedSince ??= Date.now();
      if (Date.now() - shortedSince < HOLD_MS) return;
      this.stop();
      writeMarker('held');
      this.enter('held');
    }, POLL_MS);
  }

  private enter(trigger: MaintenanceTrigger): void {
    this.current = { active: true, trigger };
    this.log.warn(`*** MAINTENANCE (${trigger}): the local page offers every action, re-pairing and reset included ***`);
    this.changed.emit(this.current);
  }
}
