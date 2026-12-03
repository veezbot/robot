#!/usr/bin/env node
// VeezBot - veezbot.com
// Run FROM dev machine. Switches the Pi to dev mode (pi-mode.mjs), syncs dist/ and restarts veezbot-dev.
// Skips gracefully if Pi is offline.
// Usage: node scripts/remote-deploy-dist.mjs  (or: pnpm deploy:dist)
import { join } from 'node:path';
import { isPiOnline, ssh, scp, syncDir, remote, writeRobotConfig, ROBOT_DIR, PI_DIR } from './pi.mjs';
import { enterDevMode } from './pi-mode.mjs';

if (!(await isPiOnline())) {
  console.log('==> Pi offline, skipping deploy.');
  process.exit(0);
}

console.log('==> Stopping app on Pi...');
await enterDevMode();

const hasNodeModules = await ssh(`[ -d ${PI_DIR}/node_modules ]`, { silent: true })
  .then(() => true)
  .catch(() => false);

if (!hasNodeModules) {
  console.log('==> First deploy: syncing package files...');
  await scp([
    join(ROBOT_DIR, 'package.json'),
    join(ROBOT_DIR, 'pnpm-lock.yaml'),
    join(ROBOT_DIR, 'pnpm-workspace.yaml'),
    remote(`${PI_DIR}/`),
  ]);
  await ssh(`mkdir -p ${PI_DIR}/lib`);
  await scp([join(ROBOT_DIR, 'lib', 'package.json'), remote(`${PI_DIR}/lib/`)]);

  console.log('==> Installing dependencies on Pi...');
  await ssh(
    `export NVM_DIR=$HOME/.nvm; [ -s $NVM_DIR/nvm.sh ] && source $NVM_DIR/nvm.sh; export PATH=$HOME/.local/share/pnpm:$PATH; cd ${PI_DIR} && pnpm install --frozen-lockfile && npm rebuild pigpio i2c-bus --prefix .`,
  );
}

console.log('==> Syncing lib/dist/...');
await syncDir(join(ROBOT_DIR, 'lib', 'dist'), `${PI_DIR}/lib/dist`);

console.log('==> Syncing dist/...');
await syncDir(join(ROBOT_DIR, 'dist'), `${PI_DIR}/dist`);

console.log('==> Waiting for port 8888 to clear...');
await ssh("sudo fuser -k 8888/tcp 2>/dev/null || true; while sudo ss -tlnp | grep -q ':8888'; do sleep 0.2; done").catch(() => {});

const { IDENTITY_KEY, SERVER_URL } = process.env;
if (IDENTITY_KEY && SERVER_URL) {
  // The dev service's own config (VEEZBOT_CONFIG_PATH): /boot stays the release's.
  console.log(`==> Writing ${PI_DIR}/veezbot.config.json (${SERVER_URL})...`);
  await writeRobotConfig(`${PI_DIR}/veezbot.config.json`, { identityKey: IDENTITY_KEY, serverUrl: SERVER_URL });
}

console.log('==> Starting app on Pi...');
await ssh('sudo systemctl start veezbot-dev');

console.log('==> Done.');
