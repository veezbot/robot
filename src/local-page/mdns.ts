// VeezBot - veezbot.com
import { networkInterfaces } from 'os';
import makeMdns from 'multicast-dns';
import { LogService } from '../log/log.service';

const TTL_S = 120;

const ipv4Addresses = () => Object.values(networkInterfaces()).flat()
  .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a!.address);

/**
 * Answers `<name>.local` with the robot's addresses. Our own responder rather than an avahi alias: the same code on a
 * Pi and a dev machine, nothing to install, and the Pi's own hostname is left alone (avahi keeps answering for it).
 */
export function publishMdns(name: string, log: LogService): () => void {
  const host = `${name}.local`;
  const mdns = makeMdns({ reuseAddr: true });
  mdns.on('error', (err: Error) => log.warn(`mDNS: ${err.message}`));
  mdns.on('query', (query) => {
    if (!query.questions.some((q) => q.name.toLowerCase() === host && (q.type === 'A' || (q.type as string) === 'ANY'))) return;
    mdns.respond({ answers: ipv4Addresses().map((data) => ({ name: host, type: 'A' as const, ttl: TTL_S, flush: true, data })) });
  });
  log.info(`mDNS: ${host} → ${ipv4Addresses().join(', ') || 'no address yet'}`);
  return () => mdns.destroy();
}
