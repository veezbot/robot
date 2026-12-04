// VeezBot - veezbot.com
import { z } from 'zod';
import { ED25519_HEX_RE } from '../identity';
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
      serverUrl:  z.string(),
      rtspUrlSet: z.boolean(),
      onvifSet:   z.boolean(),
    }),
    /** null: none yet, the robot generates it on its first start. */
    identity: z.object({
      publicKey:   z.string(),
      fingerprint: z.string(),
      /** `config`: set by hand (env IDENTITY_KEY or `identityKey`), `generated`: the robot's own key file. */
      source:      z.enum(['config', 'generated']),
    }).nullable(),
    lastConnection: z.object({ version: z.string(), at: z.string() }).nullable(),
    /** A PIN unlocks its local page while it is paired (`robot.pin.set`). */
    localPagePin: z.boolean(),
    /** The maintenance jumper is shorted right now: left in place, it opens a maintenance window at every start. */
    maintenanceJumperInPlace: z.boolean(),
  }),
  runsOn:   'robot',
  audience: 'user',
  readOnly: true,
});

export const RobotConfigGetOp = defineOp({
  name:        'robot.config.get',
  summary:     'This robot\'s local config as it stands: server, camera, Wi-Fi networks, page PIN',
  description: 'Read on request only. Passwords never leave the robot: camera addresses come with theirs masked, '
    + 'Wi-Fi networks by name only.',
  input:       z.object({}),
  output:      z.object({
    serverUrl: z.string(),
    /** Their password masked (`rtsp://admin:•••@host:554/stream`); null when not set. */
    camera:    z.object({ onvif: z.string().nullable(), rtspUrl: z.string().nullable() }),
    /** null: the system's Wi-Fi is not the robot's (no NetworkManager, a container). */
    wifi:      z.object({
      connected: z.object({ ssid: z.string(), signal: z.number() }).nullable(),
      saved:     z.array(z.object({ name: z.string(), active: z.boolean() })),
    }).nullable(),
    maintenanceJumper:        z.enum(['on', 'off']),
    maintenanceJumperInPlace: z.boolean(),
    localPagePin:             z.boolean(),
    /** Env vars set for this process, overriding the files. */
    env:                      z.array(z.string()),
  }),
  runsOn:   'robot',
  audience: 'user',
  readOnly: true,
});

export const RobotConfigSetOp = defineOp({
  name:        'robot.config.set',
  summary:     'Write the robot\'s local config (server, camera, identity); applied on the next start',
  description: 'Merged into the existing file: fields left out are kept, an empty camera URL removes it.',
  input: z.object({
    serverUrl: z.url().optional().describe('The veezbot server (default https://api.veezbot.com)'),
    identityKey: z.string().regex(ED25519_HEX_RE, '64 hex characters').optional()
      .describe('A private key (hex seed) to give the robot a known identity; left out, it generates its own'),
    rtspUrl:   z.url().nullable().optional().describe('rtsp://user:password@host:554/stream (empty: removed)'),
    onvif:     z.url().nullable().optional().describe('http://user:password@host:port (empty: removed)'),
    maintenanceJumper: z.enum(['on', 'off']).optional()
      .describe('off: GPIO 26 is not read as the maintenance jumper (a HAT using it); the SD card file still works'),
  }).refine((input) => Object.values(input).some((v) => v !== undefined), 'Nothing to set'),
  output: z.object({
    path:    z.string(),
    changed: z.array(z.string()),
  }),
  runsOn:   'robot',
  audience: 'user',
  secrets:  ['identityKey', 'rtspUrl', 'onvif'],
  appliedOnRestart: true,
});
