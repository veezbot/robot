#!/usr/bin/env node
// VeezBot - veezbot.com
// Run FROM dev machine. Installs the dev service `veezbot-dev` on the Pi (install-service.sh).
// Usage: node scripts/remote-install-service.mjs  (or: pnpm install:service)
import { installDevService } from './pi-mode.mjs';

await installDevService();
console.log('==> Done.');
