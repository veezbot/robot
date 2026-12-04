// VeezBot - veezbot.com
import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { hostname } from 'os';
import QRCode from 'qrcode';
import { Op, OpDispatcher, OpError, OpErrorCode } from '@veezbot/robot-lib';
import { LogService } from '../log/log.service';
import { PairingService } from '../pairing/pairing.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { WifiService } from '../wifi/wifi.service';
import { HOTSPOT_IP } from '../wifi/nmcli';
import { RUNTIME } from '../runtime';
import { LOCAL_PAGE_HTML } from './page';
import { publishMdns, SHARED_NAME, type MdnsPublisher } from './mdns';
import { localPagePort } from './local-page-urls';

const MAX_BODY = 16 * 1024;
/** Lets the response reach the browser before the process exits. */
const RESTART_DELAY_MS = 500;
/** What a phone on the setup hotspot may do while its window is open (besides reading): give the robot a network. */
const HOTSPOT_OPS = ['robot.wifi.scan', 'robot.wifi.add'];

/**
 * The robot's own page, on its network: status, pairing code, camera setup. Every action is a registry op run through
 * the dispatcher, like the CLI. Locked to read-only ops unless the server said this robot is unpaired; maintenance unlocks everything.
 */
export class LocalPageService {
  private readonly server: Server;
  private readonly mdnsName: string;
  private mdns: MdnsPublisher | null = null;

  constructor(
    private readonly dispatcher: OpDispatcher,
    private readonly pairing: PairingService,
    private readonly maintenance: MaintenanceService,
    private readonly wifi: WifiService,
    private readonly fingerprint: string,
    /** Applies a changed local config: the supervisor (systemd, docker-entrypoint.sh) starts the app again. */
    private readonly restart: (reason: string) => void,
    private readonly log: LogService,
  ) {
    this.mdnsName = fingerprint.toLowerCase();
    this.server = createServer((req, res) => void this.handle(req, res));
  }

  start(): void {
    const port = localPagePort();
    // A busy or forbidden port is not fatal: the robot works without its page.
    this.server.on('error', (err: NodeJS.ErrnoException) => this.log.warn(`Local page unavailable on port ${port}: ${err.code ?? err.message}`));
    this.server.listen(port, () => {
      this.log.info(`Local page on port ${port}`);
      // In a container multicast stays inside its network: the page is reached by the host's address there.
      if (RUNTIME !== 'docker') this.mdns = publishMdns(this.mdnsName, this.fingerprint, port, this.log);
    });
  }

  stop(): void {
    this.mdns?.stop();
    this.server.close();
  }

  /** Changes refused: a paired robot (or one whose pairing is unknown yet), unless in maintenance. */
  private get locked(): boolean {
    return this.pairing.state.paired !== false && !this.maintenance.state.active;
  }

  /** A phone on the setup hotspot: Wi-Fi ops only (during the window), whoever the robot belongs to. */
  private viaHotspot(req: IncomingMessage): boolean {
    return this.wifi.state.hotspot && localIPv4(req) === HOTSPOT_IP;
  }

  private allowed(op: Op, req: IncomingMessage): boolean {
    if (op.audience !== 'user') return false;
    if (op.maintenance && !this.maintenance.state.active) return false;
    if (this.viaHotspot(req) && !this.maintenance.state.active) {
      return (op.readOnly && op.name !== 'robot.camera.probe') || (HOTSPOT_OPS.includes(op.name) && this.wifi.state.windowOpen);
    }
    return !this.locked || op.readOnly;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (this.viaHotspot(req)) this.wifi.noteClient();
    if (!this.trustedHost(req)) {
      // A phone's connectivity check (captive portal): sent to the page. A redirect gives a rebinding page nothing to read.
      if (req.method === 'GET') { res.writeHead(302, { Location: `http://${localIPv4(req) ?? `${this.mdnsName}.local`}/` }); res.end(); return; }
      return send(res, 421, { error: { code: 'misdirected', message: 'Unknown host' } });
    }
    const path = (req.url ?? '/').split('?')[0];
    try {
      if (req.method === 'GET' && path === '/') return sendHtml(res, LOCAL_PAGE_HTML);
      if (req.method === 'GET' && path === '/api/state') return send(res, 200, await this.state(req));
      const op = /^\/api\/ops\/([a-z0-9.-]+)$/.exec(path)?.[1];
      if (req.method === 'POST' && op) return await this.runOp(req, res, op);
      send(res, 404, { error: { code: 'not_found', message: 'Not found' } });
    } catch (e) {
      const body = e instanceof OpError ? e.toBody() : { code: OpErrorCode.Internal, message: (e as Error).message ?? String(e) };
      send(res, e instanceof OpError ? (e.code === OpErrorCode.Internal ? 500 : 400) : 500, { error: body });
    }
  }

  private async state(req: IncomingMessage) {
    const { paired, online, code, replaced } = this.pairing.state;
    return {
      host:   `${this.mdnsName}.local`,
      locked: this.locked,
      paired,
      online,
      replaced,
      maintenance: this.maintenance.state,
      wifi:   { ...this.wifi.state, viaHotspot: this.viaHotspot(req) },
      code:   code && { ...code, qr: await QRCode.toString(code.url, { type: 'svg', margin: 1 }) },
      /** The other robots on this network (DNS-SD), so `veezbot.local`, whichever robot answers it, leads to any of them. */
      robots: this.mdns?.peers() ?? [],
      status: await this.dispatcher.run('robot.status', {}),
      ops:    this.dispatcher.ops.filter((op) => this.allowed(op, req)).map((op) => op.name),
    };
  }

  private async runOp(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
    // JSON only: a form posted by another site in this browser can't send it without a preflight we never allow.
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
      return send(res, 415, { error: { code: OpErrorCode.InvalidInput, message: 'application/json expected' } });
    }
    const op = this.dispatcher.ops.find((candidate) => candidate.name === name && candidate.audience === 'user');
    if (!op) throw new OpError(OpErrorCode.UnknownOp, `Unknown op ${name}`);
    if (op.maintenance && !this.maintenance.state.active) {
      throw new OpError(OpErrorCode.NotInMaintenance, `${name} needs the robot in maintenance`,
        'short GPIO 26 to GND (header pins 37 and 39) for 3 s, or put an empty veezbot-maintenance file on the SD card');
    }
    if (this.viaHotspot(req) && !this.allowed(op, req)) {
      throw new OpError(OpErrorCode.Locked, 'Through the setup hotspot: Wi-Fi setup only, for 15 minutes after it starts',
        'restart the robot to reopen it, or join its network to use the rest of the page');
    }
    if (!this.allowed(op, req)) {
      const why = this.pairing.state.paired ? 'This robot is paired' : 'The server has not said this robot is unpaired yet';
      throw new OpError(OpErrorCode.Locked, `${why}: its local page is read-only`, 'change it from veezbot.com, or put it in maintenance');
    }
    const input = parseJson(await readBody(req));
    this.log.info(`Op ${name} from ${req.socket.remoteAddress}`);
    const data = await this.dispatcher.run(name, input);
    const restart = op.appliedOnRestart;
    send(res, 200, { data, restart });
    if (restart) setTimeout(() => this.restart(`local page: ${name}`), RESTART_DELAY_MS);
  }

  /** Against DNS rebinding: a page of another site resolving its own name to this robot never gets an answer. */
  private trustedHost(req: IncomingMessage): boolean {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
    const machine = hostname().toLowerCase();
    return host === `${this.mdnsName}.local` || host === SHARED_NAME || host === 'localhost' || host === machine || host === `${machine}.local`
      || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\[[0-9a-f:.]+\]$/.test(host);
  }
}

/** The address this request reached, when IPv4 (the hotspot's, or the robot's on its network). */
function localIPv4(req: IncomingMessage): string | null {
  const address = (req.socket.localAddress ?? '').replace(/^::ffff:/, '');
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(address) ? address : null;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function sendHtml(res: ServerResponse, html: string): void {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
  res.end(html);
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body || '{}');
  } catch {
    throw new OpError(OpErrorCode.InvalidInput, 'Invalid JSON');
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString();
      if (body.length > MAX_BODY) { reject(new OpError(OpErrorCode.InvalidInput, 'Body too large')); req.destroy(); }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}
