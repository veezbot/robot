// VeezBot - veezbot.com
import { z } from 'zod';

export const RobotTelemetryEvent = {
  Push: 'telemetry:push', // robot → server (fire-and-forget, every 2s)
  Ptz:  'telemetry:ptz',  // robot → server: `RobotPtzReport` while the camera moves (~3/s), the OSD cross following it
  Failsafe: 'telemetry:failsafe', // robot → server: `RobotFailsafeReport` when its failsafe trips or clears
} as const;

export const RobotStatusSchema = z.enum(['connecting', 'sleeping', 'awake', 'error', 'updating']);
export type RobotStatus = z.infer<typeof RobotStatusSchema>;

export const BatteryDataSchema = z.object({
  voltage:  z.number(), // V
  current:  z.number(), // mA (positive = charging, negative = discharging)
  charging: z.boolean(),
});
export type BatteryData = z.infer<typeof BatteryDataSchema>;

export const NetworkQualitySchema = z.object({
  dbm:     z.number(), // signal level in dBm
  percent: z.number(), // 0–100 %
});
export type NetworkQuality = z.infer<typeof NetworkQualitySchema>;

/** Where the camera points, as it reports it: -1..1 end to end. An axis the camera lacks (no zoom) is absent. */
export const PtzPositionSchema = z.object({
  pan:  z.number().optional(),
  tilt: z.number().optional(),
  zoom: z.number().optional(),
});
export type PtzPosition = z.infer<typeof PtzPositionSchema>;

/** A position saved in the camera (its app), a preset output's `ptzPreset` is its token. */
export const PtzPresetSchema = z.object({ token: z.string(), name: z.string() });
export type PtzPreset = z.infer<typeof PtzPresetSchema>;

export const RobotTelemetryDataSchema = z.object({
  status:         RobotStatusSchema,
  errors:         z.array(z.string()),
  cpuLoad:        z.number(), // 0–100 %
  socTemp:        z.number(), // °C
  ramUsed:        z.number(), // 0–100 %
  uptime:         z.number(), // seconds
  networkQuality: NetworkQualitySchema.nullable(),
  battery:        BatteryDataSchema.nullable(),
  // Optional: robots older than PTZ don't send it.
  ptz:            PtzPositionSchema.nullable().optional(),
  // The camera's presets, for the config editor; null until the camera answers.
  ptzPresets:     z.array(PtzPresetSchema).nullable().optional(),
  // The pin frames stopped (link or driver gone): outputs held at rest until the next one. Optional: older robots.
  failsafe:       z.boolean().optional(),
});
export type RobotTelemetryData = z.infer<typeof RobotTelemetryDataSchema>;

export const RobotPtzReportSchema = RobotTelemetryDataSchema.pick({ ptz: true });
export type RobotPtzReport = z.infer<typeof RobotPtzReportSchema>;

export const RobotFailsafeReportSchema = RobotTelemetryDataSchema.pick({ failsafe: true });
export type RobotFailsafeReport = z.infer<typeof RobotFailsafeReportSchema>;
