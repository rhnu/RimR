import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  appVersion,
  changelogNotes,
  git,
  loadTargets,
  output,
  releaseInfo,
  releaseNotes,
  reportError,
} from './common.mjs';
import { findRelease, requireDraft, verifyTag } from './github.mjs';

export function scopes(paths, force = false) {
  const result = { frontend: force, rust: force };
  for (const path of paths) {
    if (
      path.endsWith('.md') ||
      path.startsWith('docs/') ||
      ['LICENSE', '.rumdl.toml'].includes(path)
    )
      continue;
    if (
      path.startsWith('app/src-tauri/') ||
      path.startsWith('modules/') ||
      path.startsWith('xtask/') ||
      path.startsWith('.cargo/') ||
      /^Cargo\.(toml|lock)$/.test(path) ||
      path === 'rusteward.toml'
    ) {
      result.rust = true;
    } else if (path.startsWith('app/')) {
      result.frontend = true;
      if (path.startsWith('app/src/commands/generated/')) result.rust = true;
    } else {
      // Unknown shared inputs fail open to full validation, rather than skipping coverage.
      result.frontend = true;
      result.rust = true;
    }
  }
  return result;
}

export function requestedTag(name, ref, event) {
  if (name === 'workflow_dispatch') {
    if (ref !== 'refs/heads/main') throw new Error('Release retries must run from main');
    const tag = event.inputs?.tag;
    if (!tag || !/^v[0-9][0-9A-Za-z.+-]*$/.test(tag))
      throw new Error('An existing version tag is required');
    return tag;
  }
  return name === 'push' && !event.deleted && ref.startsWith('refs/tags/v')
    ? ref.slice('refs/tags/'.length)
    : '';
}

function changedPaths(event, name, sha) {
  try {
    const before =
      name === 'pull_request' ? git('merge-base', event.pull_request.base.sha, sha) : event.before;
    if (!before || /^0+$/.test(before)) return null;
    return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', before, sha], {
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean);
  } catch (error) {
    console.warn(`Cannot determine changed files; running all checks: ${error.message}`);
    return null;
  }
}

export async function main() {
  const name = process.env.GITHUB_EVENT_NAME;
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  let sha = git('rev-parse', 'HEAD');
  const tag = requestedTag(name, process.env.GITHUB_REF, event);
  let info = { version: '', tag: '', prerelease: false };
  if (tag) {
    if (name === 'workflow_dispatch') {
      sha = git('rev-parse', '--verify', `refs/tags/${tag}^{commit}`);
      git('checkout', '--detach', sha);
    }
    git('merge-base', '--is-ancestor', sha, 'refs/remotes/origin/main');
    info = releaseInfo(appVersion(), tag);
    // A retry can check out a tag created before localized changelogs.
    if (name === 'workflow_dispatch' && !existsSync('CHANGELOG.zh-CN.md')) {
      changelogNotes(info.version);
    } else {
      releaseNotes(info.version);
    }
    await verifyTag(tag, sha);
    requireDraft(await findRelease(tag), tag);
  }
  const paths = tag ? null : changedPaths(event, name, sha);
  const targets = loadTargets();
  output({
    sha,
    ...info,
    ...scopes(paths ?? [], paths === null),
    targets: JSON.stringify(targets),
    'quality-runner': targets.include.find((target) => target.platform === 'windows').runner,
    'compatibility-targets': JSON.stringify({
      include: targets.include.filter((target) => target.platform !== 'windows'),
    }),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(reportError);
}
