// VeezBot - veezbot.com
import { io, Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  ErrorCode, PairingClaimedSchema, PairingCodeSchema, PairingEvent, PairingRedeemError, PairingRobotEvent, RobotNamespace,
  type PairingCode, type PairingRedeem, type PairingRedeemResult,
} from '@veezbot/robot-lib';
import { clearPairingToken, readPairingToken } from '../setup/setup-file';
import { LocalConfigService } from '../config/local-config.service';
import { LogService } from '../log/log.service';
import { ROBOT_SOCKET_OPTIONS, SocketService } from '../socket/socket.service';
import { signedAuth } from '../socket/signed-auth';
import { writeConnectedMarker } from '../update/update-files';
import { VERSION } from '../version';
import { Notifier } from '../notifier';

/** What the server said of this identity: null until it answered once. The local page locks itself unless false. */
export interface PairingState {
  paired: boolean | null;
  /** Connected to the server right now (on /robot or /pairing). */
  online: boolean;
  /** The code to claim, while unpaired and online. */
  code:   PairingCode | null;
  /** Another device or process with this identity holds the session: this one stays offline until restarted. */
  replaced: boolean;
  /** Once paired and connected: its name and its page on veezbot.com (kept while offline). */
  account:  { name: string; url: string } | null;
}

/**
 * While the server knows no robot with this identity: waits on `/pairing`, shows the code it gets (log box + QR), and
 * once someone claims it, hands back to the robot socket without a restart.
 */
export class PairingService {
  private pairing: Socket | null = null;
  private current: PairingState = { paired: null, online: false, code: null, replaced: false, account: null };
  readonly changed = new Notifier<PairingState>();

  constructor(
    private readonly socket: SocketService,
    private readonly localConfig: LocalConfigService,
    private readonly log: LogService,
  ) {
    socket.unpaired.register(() => { this.set({ paired: false }); this.start(); });
    socket.connected.register(() => {
      this.set({ paired: true, online: true, code: null });
      // Already someone's robot: a setup file's token has nothing left to do (the server would refuse it anyway).
      if (readPairingToken()) { clearPairingToken(); this.log.info('Already paired: the pairing token of the setup file is dropped'); }
    });
    socket.disconnected.register(() => this.set({ online: false }));
    socket.replaced.register(() => this.set({ replaced: true }));
    socket.info.register(({ robotId, name, webUrl }) => {
      this.set({ account: { name, url: `${webUrl.replace(/\/$/, '')}/robots?robot=${encodeURIComponent(robotId)}&tab=network` } });
    });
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
    pairing.on('connect', () => { writeConnectedMarker(VERSION); this.set({ online: true }); this.redeem(pairing); });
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

    pairing.on('connect_error', (error: Error) => {
      this.log.warn(`Pairing connection error: ${error.message}`);
      if (error.message === ErrorCode.InvalidSignature || error.message === ErrorCode.MissingIdentity) {
        this.log.error('Fatal auth error, exiting');
        process.exit(1);
      }
      if (!pairing.active) setTimeout(() => pairing.connect(), ROBOT_SOCKET_OPTIONS.reconnectionDelayMax);
    });
  }

  /** The SD card's pairing token, if any: the robot joins its account without a code. Kept until the server answered. */
  private redeem(pairing: Socket): void {
    const token = readPairingToken();
    if (!token) return;
    this.log.info('Presenting the pairing token of the setup file');
    pairing.timeout(15_000).emit(PairingRobotEvent.Redeem, { token } satisfies PairingRedeem, (err: Error | null, result?: PairingRedeemResult) => {
      if (err || !result) { this.log.warn('Pairing token: no answer, presented again on the next connection'); return; }
      if ('robotId' in result) { clearPairingToken(); this.log.info(`Pairing token accepted: robot ${result.robotId}`); return; }
      if (result.error === PairingRedeemError.Invalid) {
        clearPairingToken();
        this.log.warn('Pairing token refused (used, expired or revoked): pair this robot with its code instead');
      } else {
        this.log.warn(`Pairing token not accepted now (${result.error}): presented again on the next connection`);
      }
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
