// VeezBot - veezbot.com
import type { Op } from './op';
import { RobotConfigGetOp, RobotConfigSetOp, RobotStatusOp } from './robot.ops';
import { RobotCameraDiscoverOp, RobotCameraProbeOp } from './camera.ops';
import { RobotIdentityResetOp, RobotLogsOp, RobotMaintenanceLeaveOp, RobotResetOp } from './maintenance.ops';
import { RobotWifiAddOp, RobotWifiRemoveOp, RobotWifiScanOp } from './wifi.ops';
import { RobotPinSetOp } from './pin.ops';

export * from './op';
export * from './dispatch';
export * from './fields';
export * from './robot.ops';
export * from './camera.ops';
export * from './maintenance.ops';
export * from './wifi.ops';
export * from './pin.ops';

/** Every op, whoever runs it: the entry points (CLI, REST, MCP, docs) are built by walking this list. */
export const OPS: readonly Op<any, any>[] = [
  RobotStatusOp, RobotConfigGetOp, RobotConfigSetOp, RobotCameraProbeOp, RobotCameraDiscoverOp,
  RobotMaintenanceLeaveOp, RobotIdentityResetOp, RobotResetOp, RobotLogsOp, RobotWifiScanOp, RobotWifiAddOp, RobotWifiRemoveOp,
  RobotPinSetOp,
];

const names = OPS.map((op) => op.name);
const duplicate = names.find((name, i) => names.indexOf(name) !== i);
if (duplicate) throw new Error(`Op ${duplicate} declared twice`);
