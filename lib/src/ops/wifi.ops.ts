// VeezBot - veezbot.com
import { z } from 'zod';
import { defineOp } from './op';

export const RobotWifiScanOp = defineOp({
  name:        'robot.wifi.scan',
  summary:     'List the Wi-Fi networks the robot sees',
  description: 'While it runs its setup hotspot, the networks seen just before it started (one radio: no scan meanwhile).',
  input:       z.object({}),
  output:      z.object({
    networks: z.array(z.object({ ssid: z.string(), signal: z.number(), secured: z.boolean() })),
  }),
  runsOn:   'robot',
  audience: 'user',
  readOnly: true,
});

export const RobotWifiRemoveOp = defineOp({
  name:        'robot.wifi.remove',
  summary:     'Forget a Wi-Fi network saved on the robot',
  description: 'Never the one it is connected through: it would go offline (connect it to another network first).',
  input:       z.object({ name: z.string().min(1).max(64).describe('The saved network, as robot.config.get lists it') }),
  output:      z.object({ removed: z.boolean() }),
  runsOn:      'robot',
  audience:    'user',
});

export const RobotWifiAddOp = defineOp({
  name:        'robot.wifi.add',
  summary:     'Give the robot a Wi-Fi network; from its setup hotspot, it leaves the hotspot to join it',
  description: 'joining: the hotspot stops while the robot tries (it comes back with the error on a failure). saved: kept for '
    + 'when it is in range, the current connection untouched.',
  input: z.object({
    ssid:     z.string().min(1).max(32),
    password: z.string().min(8).max(63).optional().describe('WPA2 / WPA3 passphrase; none for an open network'),
  }),
  output:   z.object({ status: z.enum(['joining', 'saved']) }),
  runsOn:   'robot',
  audience: 'user',
  secrets:  ['password'],
});
