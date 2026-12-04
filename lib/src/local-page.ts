// VeezBot - veezbot.com
import { z } from 'zod';

/** Plain http to the robot itself on its network: a private IPv4 or a `.local` name, a port at most. */
export const LOCAL_PAGE_URL_RE = /^http:\/\/(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|[a-z0-9-]+\.local)(:\d{2,5})?\/$/;

/** On `/robot`, robot -> server, on connect: where its local page is, shown to its owner only on veezbot.com. */
export const RobotLocalPageEvent = {
  Report: 'robot:local-page',
} as const;

export const LocalPageReportSchema = z.object({ urls: z.array(z.string().regex(LOCAL_PAGE_URL_RE)).max(6) });
export type LocalPageReport = z.infer<typeof LocalPageReportSchema>;
