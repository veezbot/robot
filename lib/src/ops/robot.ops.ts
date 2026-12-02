// VeezBot - veezbot.com
import { z } from 'zod';
import { defineOp } from './op';

export const RobotStatusOp = defineOp({
  name:     'robot.status',
  summary:  'Version, local config and last server connection of the robot',
  input:    z.object({}),
  output:   z.object({
    version:  z.string(),
    runtime:  z.enum(['systemd', 'docker']),
    config:   z.object({
      files:      z.array(z.object({ path: z.string(), state: z.enum(['loaded', 'missing', 'unreadable']) })),
      /** Env vars set for this process, overriding the files. */
      env:        z.array(z.string()),
      serverUrl:  z.string().nullable(),
      tokenSet:   z.boolean(),
      rtspUrlSet: z.boolean(),
      onvifSet:   z.boolean(),
    }),
    lastConnection: z.object({ version: z.string(), at: z.string() }).nullable(),
  }),
  runsOn:   'robot',
  audience: 'user',
});

export const RobotConfigSetOp = defineOp({
  name:        'robot.config.set',
  summary:     'Write the robot\'s local config (token, server, camera); applied on the next start',
  description: 'Merged into the existing file: fields left out are kept, an empty camera URL removes it.',
  input: z.object({
    serverUrl: z.url().optional().describe('The veezbot server, e.g. https://api.veezbot.com'),
    token:     z.string().min(1).optional().describe('The robot\'s token, from its page on veezbot.com'),
    rtspUrl:   z.url().nullable().optional().describe('rtsp://user:password@host:554/stream (empty: removed)'),
    onvif:     z.url().nullable().optional().describe('http://user:password@host:port (empty: removed)'),
  }).refine((input) => Object.values(input).some((v) => v !== undefined), 'Nothing to set'),
  output: z.object({
    path:    z.string(),
    changed: z.array(z.string()),
  }),
  runsOn:   'robot',
  audience: 'user',
  secrets:  ['token', 'rtspUrl', 'onvif'],
});
