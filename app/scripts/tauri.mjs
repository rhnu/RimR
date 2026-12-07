import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { logError, run } from '@tauri-apps/cli';

function steamHelperConfig(command, args) {
  const separator = args.indexOf('--');
  const { values } = parseArgs({
    args: separator === -1 ? args : args.slice(0, separator),
    options: {
      target: { type: 'string', short: 't' },
      debug: { type: 'boolean', short: 'd' },
      release: { type: 'boolean' },
      'no-bundle': { type: 'boolean' },
      'no-sign': { type: 'boolean' },
    },
    strict: false,
    allowPositionals: true,
  });
  const host = execFileSync('rustc', ['--print', 'host-tuple'], { encoding: 'utf8' }).trim();
  const target = values.target ?? process.env.CARGO_BUILD_TARGET ?? host;
  const debug = command === 'dev' ? !values.release : values.debug;
  const profile = debug ? 'debug' : 'release';
  const base = 'rimr-steam-native';
  const directory = `binaries/${profile}/${target}`;
  const windows = target.includes('-windows-');
  const macos = target.endsWith('-apple-darwin');
  const linux = target.includes('-linux-');
  if (!/^[a-z0-9_-]+$/i.test(target) || !(windows || macos || linux)) {
    throw new Error(`Unsupported Steam helper target: ${target}`);
  }
  const name = windows ? `${base}-${target}.exe` : macos ? base : `${base}.gz`;
  const source = `${directory}/${name}`;
  const staged = resolve('src-tauri', source);
  const signed = macos && command !== 'dev' && !values['no-bundle'] && !values['no-sign'];

  execFileSync(
    'cargo',
    [
      'run',
      '--locked',
      '--target',
      host,
      '-p',
      'xtask',
      '--',
      'stage-steam-helper',
      '--target',
      target,
      '--output',
      staged,
      ...(debug ? [] : ['--release']),
      ...(signed ? ['--sign'] : []),
    ],
    { stdio: 'inherit' },
  );

  if (windows) return { bundle: { externalBin: [`${directory}/${base}`] } };

  process.env.RIMR_STEAM_HELPER = staged;
  if (macos) {
    // This file is signed during staging so the main app keeps its own entitlements.
    return { bundle: { macOS: { files: { [`MacOS/${name}`]: source } } } };
  }
  const files = { [`/usr/bin/${name}`]: source };
  return { bundle: { linux: { appimage: { files }, deb: { files }, rpm: { files } } } };
}

const args = process.argv.slice(2);
const commandIndex = args.findIndex((arg) => !arg.startsWith('-'));
const command = args[commandIndex];
try {
  const options = args.slice(commandIndex + 1);
  if (
    ['dev', 'build', 'bundle'].includes(command) &&
    !options.some((arg) => ['-h', '--help', '-V', '--version'].includes(arg))
  ) {
    const config = steamHelperConfig(command, options);
    args.splice(commandIndex + 1, 0, '--config', JSON.stringify(config));
  }
  await run(args, 'pnpm tauri');
} catch (error) {
  logError(error.message);
  process.exitCode = 1;
}
