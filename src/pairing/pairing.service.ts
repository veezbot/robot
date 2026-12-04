// VeezBot - veezbot.com
import { io, Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  ErrorCode, PairingClaimedSchema, PairingCodeSchema, PairingEvent, PairingRobotEvent, RobotNamespace,
  type IdentifySignals, type PairingCode, type PairingPage,
} from '@veezbot/robot-lib';
import { localPageUrls } from '../local-page/local-page-urls';
import { LocalConfigService } from '../config/local-config.service';
import { LogService } from '../log/log.service';
import { ROBOT_SOCKET_OPTIONS, SocketService } from '../socket/socket.service';
import { signedAuth } from '../socket/signed-auth';
import { writeConnectedMarker } from '../update/update-files';
import { VERSION } from '../version';
import { Notifier } from '../notifier';
import { identify } from '../identify/identify';

/** What the server said of this identity: null until it answered once. The local page locks itself unless false. */
export interface PairingState {
  paired: boolean | null;
  /** Connected to the server right now (on /robot or /pairing). */
  online: boolean;
  /** The code to claim, while unpaired and online. */
  code:   PairingCode | null;
  /** Another device or process with this identity holds the session: this one stays offline until restarted. */
  replaced: boolean;
}

/**
 * While the server knows no robot with this identity: waits on `/pairing`, shows the code it gets (log box + QR), and
 * once someone claims it, hands back to the robot socket without a restart.
 */
export class PairingService {
  private pairing: Socket | null = null;
  private current: PairingState = { paired: null, online: false, code: null, replaced: false };
  readonly changed = new Notifier<PairingState>();

  constructor(
    private readonly socket: SocketService,
    private readonly localConfig: LocalConfigService,
    private readonly log: LogService,
  ) {
    socket.unpaired.register(() => { this.set({ paired: false }); this.start(); });
    socket.connected.register(() => this.set({ paired: true, online: true, code: null }));
    socket.disconnected.register(() => this.set({ online: false }));
    socket.replaced.register(() => this.set({ replaced: true }));
  }

  get state(): PairingState {
    return this.current;
  }

  private set(patch: Partial<PairingState>): void {
    this.current = { ...this.current, ...patch };
    this.changed.emit(this.current);
  }

  private start(): void {
    if (this.pairing) return;
    const url = `${this.localConfig.serverUrl}${RobotNamespace.Pairing}`;
    this.log.info(`Waiting to be claimed (${this.localConfig.identity.fingerprint}) on ${url}`);
    const pairing: Socket = io(url, {
      ...ROBOT_SOCKET_OPTIONS,
      auth: signedAuth(this.localConfig.identity, RobotNamespace.Pairing, () => pairing),
    });
    this.pairing = pairing;

    // The server accepted this release's identity: healthy for the updater too, or a first install of a robot nobody
    // has claimed yet would roll back (and an install without a previous release would fail).
    pairing.on('connect', () => {
      writeConnectedMarker(VERSION);
      this.set({ online: true });
      pairing.emit(PairingRobotEvent.Page, { urls: localPageUrls(this.localConfig.identity.fingerprint) } satisfies PairingPage);
    });
    pairing.on('disconnect', () => this.set({ online: false, code: null }));

    pairing.on(PairingEvent.Code, (raw: unknown) => {
      const parsed = PairingCodeSchema.safeParse(raw);
      if (!parsed.success) { this.log.warn(`Invalid pairing code: ${parsed.error.message}`); return; }
      this.set({ code: parsed.data });
      void this.show(parsed.data);
    });

    pairing.on(PairingEvent.Claimed, (raw: unknown) => {
      const parsed = PairingClaimedSchema.safeParse(raw);
      this.log.info(`Claimed${parsed.success ? ` as robot ${parsed.data.robotId}` : ''}`);
      this.stop();
      this.set({ paired: true, code: null });
      this.socket.reconnect();
    });

    pairing.on(PairingEvent.Identify, (_raw: unknown, ack?: (signals: IdentifySignals) => void) => {
      const { fingerprint } = this.localConfig.identity;
      this.log.warn(`*** ${fingerprint}: someone near this robot asks it to show itself, before adding it to their account ***`);
      const signals = identify(fingerprint, this.localConfig.onvifUrl);
      this.log.info(`Identify: LED ${signals.light ? 'blinking' : 'none'}, voice ${signals.voice ? 'on' : 'none'}, camera ${signals.camera ? 'nodding' : 'none'}`);
      if (typeof ack === 'function') ack(signals);
    });

    pairing.on('connect_error', (error: Error) => {
      this.log.warn(`Pairing connection error: ${error.message}`);
      if (error.message === ErrorCode.InvalidSignature || error.message === ErrorCode.MissingIdentity) {
        this.log.error('Fatal auth error, exiting');
        process.exit(1);
      }
      if (!pairing.active) setTimeout(() => pairing.connect(), ROBOT_SOCKET_OPTIONS.reconnectionDelayMax);
    });
  }

  private stop(): void {
    this.pairing?.close();
    this.pairing = null;
  }

  private async show({ code, url, expiresAt }: PairingCode): Promise<void> {
    const qr = await QRCode.toString(url, { type: 'terminal', small: true }).catch(() => '');
    const lines = [
      '┌──────────────────────────────────────────────────────────────',
      `│ Add this robot to your account: ${url}`,
      `│ or enter the code ${code} on veezbot.com (Robots → Add a robot)`,
      `│ ${this.localConfig.identity.fingerprint}, code valid until ${new Date(expiresAt).toLocaleTimeString()}`,
      '└──────────────────────────────────────────────────────────────',
      ...qr.split('\n').filter((line) => line.trim()),
    ];
    for (const line of lines) this.log.info(line);
  }
}
