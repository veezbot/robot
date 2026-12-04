// VeezBot - veezbot.com
import { z } from 'zod';

/**
 * Put on the SD card next to veezbot.config.json: prepared on veezbot.com (built in the owner's browser, so the Wi-Fi
 * and camera never reach the server), read once when the robot starts, then deleted.
 */
export const SETUP_FILE = 'veezbot-setup.json';

/** `vzt_` and 32 random bytes, base64url: a one-time pairing token. The server keeps only its hash. */
export const PAIRING_TOKEN_RE = /^vzt_[A-Za-z0-9_-]{43}$/;

export const SetupFileSchema = z.object({
  version:      z.literal(1),
  /** The robot presents it once online: it joins the account that made it, no code to type. */
  pairingToken: z.string().regex(PAIRING_TOKEN_RE).optional(),
  /** The server that made the token (its default: https://api.veezbot.com). */
  serverUrl:    z.url().optional(),
  wifi:         z.object({ ssid: z.string().min(1).max(32), password: z.string().min(8).max(63).optional() }).optional(),
  rtspUrl:      z.url().optional(),
  onvif:        z.url().optional(),
});
export type SetupFile = z.infer<typeof SetupFileSchema>;
