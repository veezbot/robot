// VeezBot - veezbot.com
import { z } from 'zod';

export const RobotConfigEvent = {
  Get:    'config:get',    // robot → server (with ack)
  Update: 'config:update', // server → robot (push, no ack)
} as const;

export const PinOpSchema = z.enum(['digital', 'pwm', 'servo']);
export type PinOp = z.infer<typeof PinOpSchema>;

/**
 * The maintenance jumper's pin (BCM; header pin 37, right above the GND of pin 39): never driven, whatever the config.
 * Not GPIO 21 at the header's corner: robots drive motors on 20 / 21, and I2S sound HATs take 18-21.
 */
export const MAINTENANCE_GPIO = 26;

/** A GPIO a config may drive (BCM number). */
export const GpioPinSchema = z.number().int().min(0)
  .refine((pin) => pin !== MAINTENANCE_GPIO, `GPIO ${MAINTENANCE_GPIO} is reserved for the maintenance jumper`);

export const PinConfigSchema = z.object({
  pin:          GpioPinSchema,
  op:           PinOpSchema,
  defaultValue: z.number(),
});
export type PinConfig = z.infer<typeof PinConfigSchema>;

// `alsa`: a sound card of the robot (the only source before the choice existed: no `source` means `alsa`).
// `rtsp`: the audio track of the robot's local `rtspUrl` (see VideoSourceSchema). No audio: no `audio` at all.
export const AudioSourceSchema = z.enum(['alsa', 'rtsp']);
export type AudioSource = z.infer<typeof AudioSourceSchema>;

export const AudioConfigSchema = z.union([
  z.object({ source: z.literal('alsa').optional(), alsaDevice: z.string().min(1) }),
  z.object({ source: z.literal('rtsp') }),
]);
export type AudioConfig = z.infer<typeof AudioConfigSchema>;

// `rpicam`: the Pi camera. `rtsp`: the URL in the robot's local config, never sent by the server (the robot
// would open whatever it is given). `none`: no video.
export const VideoSourceSchema = z.enum(['rpicam', 'rtsp', 'none']);
export type VideoSource = z.infer<typeof VideoSourceSchema>;

// Absent: `rpicam`, what every robot streamed before the choice existed.
export const VideoConfigSchema = z.object({ source: VideoSourceSchema });
export type VideoConfig = z.infer<typeof VideoConfigSchema>;

// A camera's pan / tilt / zoom, driven through the camera named in the robot's local config (never sent by the
// server). `speed`: the value is a velocity, 0 stops. `position`: the value is where the axis goes, -1..1 end to end.
export const PtzAxisSchema = z.enum(['pan', 'tilt', 'zoom']);
export type PtzAxis = z.infer<typeof PtzAxisSchema>;

export const PtzModeSchema = z.enum(['speed', 'position']);
export type PtzMode = z.infer<typeof PtzModeSchema>;

export const PtzAxisConfigSchema = z.object({ axis: PtzAxisSchema, mode: PtzModeSchema });
export type PtzAxisConfig = z.infer<typeof PtzAxisConfigSchema>;

// Lean config — only what the robot needs at runtime
export const RobotConfigSchema = z.object({
  pins:    z.array(PinConfigSchema).optional(),
  ptz:     z.array(PtzAxisConfigSchema).optional(),
  // The camera can't move pan and tilt together (Tapo): in speed, one of the two moves, the one pushed last.
  ptzOneAxis: z.boolean().optional(),
  audio:   AudioConfigSchema.optional(),
  video:   VideoConfigSchema.optional(),
});
export type RobotConfig = z.infer<typeof RobotConfigSchema>;

// Payload the server sends back on config:get ack
export const RobotConfigInitSchema = z.object({
  robotId:       z.string(),
  videoWhipUrl:  z.string(),
  audioWhipUrl:  z.string(),
  /** The WHIP `Authorization` of this connection only: void once it closes, never a lasting secret in ffmpeg's args. */
  publishToken:  z.string(),
  config:        RobotConfigSchema,
});
export type RobotConfigInit = z.infer<typeof RobotConfigInitSchema>;
