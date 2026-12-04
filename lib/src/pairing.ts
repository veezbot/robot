// VeezBot - veezbot.com
import { z } from 'zod';

/** On the `/pairing` namespace, server → robot. */
export const PairingEvent = {
  /** A code to show, sent on connect and again before it expires. */
  Code:    'pairing:code',
  /** Someone claimed it: the robot connects to `/robot`, its identity now known. */
  Claimed: 'pairing:claimed',
} as const;

/** What the robot does to show itself: blinks its board LED, speaks (if a speaker is plugged in), nods its PTZ camera. */
export const IdentifySignalsSchema = z.object({ light: z.boolean(), voice: z.boolean(), camera: z.boolean() });
export type IdentifySignals = z.infer<typeof IdentifySignalsSchema>;

export const PairingCodeSchema = z.object({
  code:      z.string(),
  /** The web page that claims it. */
  url:       z.url(),
  expiresAt: z.string(), // ISO date
});
export type PairingCode = z.infer<typeof PairingCodeSchema>;

export const PairingClaimedSchema = z.object({ robotId: z.string() });
export type PairingClaimed = z.infer<typeof PairingClaimedSchema>;
