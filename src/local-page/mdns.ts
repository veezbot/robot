// VeezBot - veezbot.com
import makeMdns from 'multicast-dns';
import { LogService } from '../log/log.service';
import { ipv4Addresses } from './local-page-urls';

const TTL_S = 120;
/** Every robot answers it too: one robot on the network, no name to know. Shared by several, any of them answers. */
export const SHARED_NAME = 'veezbot.local';

/**
 * Answers `<name>.local` (and `veezbot.local`) with the robot's addresses. Our own responder rather than an avahi alias: the same code on a
 * Pi and a dev machine, nothing to install, and the Pi's own hostname is left alone (avahi keeps answering for it).
 */
export function publishMdns(name: string, log: LogService): () => void {
  const host = `${name}.local`;
  const mdns = makeMdns({ reuseAddr: true });
  mdns.on('error', (err: Error) => log.warn(`mDNS: ${err.message}`));
  mdns.on('query', (query) => {
    for (const q of query.questions) {
      const name = q.name.toLowerCase();
      if ((name !== host && name !== SHARED_NAME) || (q.type !== 'A' && (q.type as string) !== 'ANY')) continue;
      // The shared name is not ours alone: no cache flush, or each robot's answer would evict the others'.
      const flush = name === host;
      mdns.respond({ answers: ipv4Addresses().map((data) => ({ name, type: 'A' as const, ttl: TTL_S, flush, data })) });
    }
  });
  log.info(`mDNS: ${host} and ${SHARED_NAME} → ${ipv4Addresses().join(', ') || 'no address yet'}`);
  return () => mdns.destroy();
}
