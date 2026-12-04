// VeezBot - veezbot.com
import { io, Socket } from 'socket.io-client';
import {
  ErrorCode, ROBOT_PROTOCOL, RobotNamespace, RobotSessionEvent, RobotSessionInfoSchema, type RobotSessionInfo, type WsResponse,
} from '@veezbot/robot-lib';
import { Notifier } from '../notifier';
import { LogService } from '../log/log.service';
import { LocalConfigService } from '../config/local-config.service';
import { VERSION } from '../version';
import { signedAuth } from './signed-auth';

/** Structural slice of a zod schema: the robot reads the lib's schemas without depending on zod itself. */
export interface Schema<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: unknown };
}

export type Ack = (response: WsResponse<Record<string, unknown>>) => void;

/** Options of every robot socket: reconnects forever while the server is unreachable. */
export const ROBOT_SOCKET_OPTIONS = {
  transports: ['websocket'],
  reconnection: true,
  reconnectionDelay: 3_000,
  reconnectionDelayMax: 10_000,
  reconnectionAttempts: Infinity,
};

export class SocketService {
  private readonly socket: Socket;

  readonly connected    = new Notifier();
  readonly disconnected = new Notifier();
  readonly heartbeat    = new Notifier();
  /** The server knows no robot with this identity (never paired, or revoked): PairingService takes over. */
  readonly unpaired     = new Notifier();
  /** Another connection with this identity took over: no reconnection until the next start, or both would take turns. */
  readonly replaced     = new Notifier();
  /** Which robot this identity is on the server, sent on each connection. */
  readonly info         = new Notifier<RobotSessionInfo>();
  private wasReplaced   = false;

  constructor(localConfig: LocalConfigService, private readonly log: LogService) {
    log.info(`Connecting to ${localConfig.serverUrl}${RobotNamespace.Robot} (version ${VERSION}, protocol ${ROBOT_PROTOCOL})`);
    this.socket = io(`${localConfig.serverUrl}${RobotNamespace.Robot}`, {
      ...ROBOT_SOCKET_OPTIONS,
      auth: signedAuth(localConfig.identity, RobotNamespace.Robot, () => this.socket),
    });

    this.socket.on('connect', () => {
      log.info('Connected');
      this.connected.emit();
    });

    this.socket.on(RobotSessionEvent.Replaced, () => { this.wasReplaced = true; });
    this.handle(RobotSessionEvent.Info, RobotSessionInfoSchema, (info) => this.info.emit(info));

    this.socket.on('ws:ping', (ack: () => void) => { ack(); this.heartbeat.emit(); });

    this.socket.on('disconnect', (reason) => {
      log.warn(`Disconnected: ${reason}`);
      this.disconnected.emit();
      if (this.wasReplaced) {
        log.warn(`Replaced by another connection with this identity (${localConfig.identity.fingerprint}): not reconnecting until the robot restarts`);
        this.replaced.emit();
        return;
      }
      // The server closed it (identity revoked, robot deleted): Socket.IO won't retry, the next attempt tells which.
      // Delayed, so a server closing every attempt never meets a tight loop.
      if (reason === 'io server disconnect') setTimeout(() => this.socket.connect(), ROBOT_SOCKET_OPTIONS.reconnectionDelay);
    });

    // A refusal by the server's middleware is final for Socket.IO: no automatic retry after it.
    this.socket.on('connect_error', (error: Error) => {
      if (error.message === ErrorCode.UnknownRobot) {
        log.warn('This robot is not paired with any account: pairing');
        this.unpaired.emit();
        return;
      }
      log.warn(`Connection error: ${error.message}`);
      if (error.message === ErrorCode.InvalidSignature || error.message === ErrorCode.MissingIdentity) {
        log.error('Fatal auth error, exiting');
        process.exit(1);
      }
      // Refused for another reason (server's DB down): retried later, as an unreachable server would be.
      if (!this.socket.active) setTimeout(() => this.socket.connect(), ROBOT_SOCKET_OPTIONS.reconnectionDelayMax);
    });
  }

  /** Once claimed: connects again, the identity now known. */
  reconnect() {
    this.log.info('Reconnecting');
    this.socket.connect();
  }

  emit(event: string, data?: unknown) {
    this.socket.emit(event, data);
  }

  rpc<T>(event: string, data?: unknown, timeoutMs = 5_000): Promise<T> {
    return new Promise((resolve, reject) => {
      this.socket.timeout(timeoutMs).emit(event, data, (err: Error | null, res: T) => {
        if (err) reject(err);
        else resolve(res);
      });
    });
  }

  /**
   * A server event, its payload validated first. A handler that throws is logged, never left to crash the process;
   * the ack (a no-op when the server sent none) answers an invalid payload or a throw with an error.
   */
  handle<T>(event: string, schema: Schema<T>, handler: (payload: T, ack: Ack) => void | Promise<void>) {
    this.socket.on(event, async (raw: unknown, callback?: Ack) => {
      const ack: Ack = typeof callback === 'function' ? callback : () => {};
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        this.log.warn(`Invalid '${event}' payload: ${String(parsed.error)}`);
        ack({ error: `Invalid payload for ${event}` });
        return;
      }
      try {
        await handler(parsed.data, ack);
      } catch (e) {
        this.log.error(`'${event}' handler failed: ${String(e)}`);
        ack({ error: String(e) });
      }
    });
  }

  close() {
    this.socket.close();
  }
}
