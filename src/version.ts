// VeezBot - veezbot.com
// Replaced by esbuild's `define` in a release build (scripts/build-release.mjs); `tsc` dev builds keep 'dev'.
declare const __VEEZBOT_VERSION__: string | undefined;

export const VERSION = typeof __VEEZBOT_VERSION__ === 'string' ? __VEEZBOT_VERSION__ : 'dev';
