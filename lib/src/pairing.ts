// VeezBot - veezbot.com
import { z } from 'zod';

/** On the `/pairing` namespace, server → robot. */
export const PairingEvent = {
  /** A code to show, sent on connect and again before it expires. */
  Code:    'pairing:code',
  /** Someone claimed it: the robot connects to `/robot`, its identity now known. */
  Claimed: 'pairing:claimed',
  /** Someone behind the robot's public address asks it to show itself before claiming it; acked with its signals. */
  Identify: 'pairing:identify',
} as const;

/** On the `/pairing` namespace, robot -> server. */
export const PairingRobotEvent = {
  /** Its local page's addresses, shown to the people behind its public address (the nearby list). */
  Page: 'pairing:page',
} as const;

/** What the robot does to show itself: blinks its board LED, speaks (if a speaker is plugged in), nods its PTZ camera. */
export const IdentifySignalsSchema = z.object({ light: z.boolean(), voice: z.boolean(), camera: z.boolean() });
export type IdentifySignals = z.infer<typeof IdentifySignalsSchema>;

/** Plain http to the robot itself on its network: a private IPv4 or a `.local` name, a port at most. */
export const LOCAL_PAGE_URL_RE = /^http:\/\/(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|[a-z0-9-]+\.local)(:\d{2,5})?\/$/;
export const PairingPageSchema = z.object({ urls: z.array(z.string().regex(LOCAL_PAGE_URL_RE)).max(6) });
export type PairingPage = z.infer<typeof PairingPageSchema>;

export const PairingCodeSchema = z.object({
  code:      z.string(),
  /** The web page that claims it. */
  url:       z.url(),
  expiresAt: z.string(), // ISO date
});
export type PairingCode = z.infer<typeof PairingCodeSchema>;

export const PairingClaimedSchema = z.object({ robotId: z.string() });
export type PairingClaimed = z.infer<typeof PairingClaimedSchema>;
