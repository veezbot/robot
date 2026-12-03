// VeezBot - veezbot.com
import { io, Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import { ErrorCode, PairingClaimedSchema, PairingCodeSchema, PairingEvent, RobotNamespace, type PairingCode } from '@veezbot/robot-lib';
import { LocalConfigService } from '../config/local-config.service';
import { LogService } from '../log/log.service';
import { ROBOT_SOCKET_OPTIONS, SocketService } from '../socket/socket.service';
import { signedAuth } from '../socket/signed-auth';
import { writeConnectedMarker } from '../update/update-files';
import { VERSION } from '../version';

/**
 * While the server knows no robot with this identity: waits on `/pairing`, shows the code it gets (log box + QR), and
 * once someone claims it, hands back to the robot socket without a restart.
 */
export class PairingService {
  private pairing: Socket | null = null;

  constructor(
    private readonly socket: SocketService,
    private readonly localConfig: LocalConfigService,
    private readonly log: LogService,
  ) {
    socket.unpaired.register(() => this.start());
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
    pairing.on('connect', () => writeConnectedMarker(VERSION));

    pairing.on(PairingEvent.Code, (raw: unknown) => {
      const parsed = PairingCodeSchema.safeParse(raw);
      if (!parsed.success) { this.log.warn(`Invalid pairing code: ${parsed.error.message}`); return; }
      void this.show(parsed.data);
    });

    pairing.on(PairingEvent.Claimed, (raw: unknown) => {
      const parsed = PairingClaimedSchema.safeParse(raw);
      this.log.info(`Claimed${parsed.success ? ` as robot ${parsed.data.robotId}` : ''}`);
      this.stop();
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
