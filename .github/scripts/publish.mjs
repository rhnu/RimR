import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { releaseInfo, releaseNotes, reportError, run } from './common.mjs';
import { sha256, verify } from './artifacts.mjs';
import { api, findRelease, requireDraft, verifyTag } from './github.mjs';

export function releaseBody(notesByLocale, files) {
  const signing = `All updater signatures have been verified against the application's public key and release version.\n\nOS code-signing status (separate from updater signatures):\n${files
    .filter((file) => file.osSignature)
    .map((file) => `- ${file.name}: ${file.osSignature}`)
    .join('\n')}\n`;
  return [
    '## Changelog',
    '### English',
    notesByLocale.en,
    '### 简体中文',
    notesByLocale['zh-CN'],
    '## Installer signatures',
    signing,
  ].join('\n\n');
}

async function main() {
  if (!process.env.GH_TOKEN || !process.env.GITHUB_REPOSITORY)
    throw new Error('GitHub release credentials are required');
  const info = releaseInfo(process.env.RIMR_RELEASE_VERSION, process.env.RIMR_RELEASE_TAG);
  const sha = process.env.RIMR_RELEASE_SHA;
  const notesByLocale = releaseNotes(info.version);
  const files = await verify(
    'dist-release',
    { ...info, sha, notesByLocale },
    process.env.GITHUB_REPOSITORY,
  );
  await verifyTag(info.tag, sha);
  let release = await findRelease(info.tag);
  requireDraft(release, info.tag);
  const body = releaseBody(notesByLocale, files);
  if (!release) {
    release = await api('releases', 'POST', {
      tag_name: info.tag,
      target_commitish: sha,
      name: `RimR ${info.tag}`,
      draft: true,
      prerelease: info.prerelease,
      body,
    });
  }
  const assets = [
    ...files.map((file) => join('dist-release', file.name)),
    'dist-release/SHA256SUMS',
  ];
  run('gh', [
    'release',
    'upload',
    info.tag,
    '--repo',
    process.env.GITHUB_REPOSITORY,
    '--clobber',
    ...assets,
  ]);
  const uploaded = await api(`releases/${release.id}/assets?per_page=100`);
  const checksums = readFileSync('dist-release/SHA256SUMS');
  const expectedAssets = [
    ...files,
    { name: 'SHA256SUMS', size: checksums.length, sha256: sha256(checksums) },
  ];
  if (
    uploaded.length !== expectedAssets.length ||
    expectedAssets.some(
      (file) =>
        !uploaded.some(
          (asset) =>
            asset.name === file.name &&
            asset.size === file.size &&
            asset.digest === `sha256:${file.sha256}`,
        ),
    )
  )
    throw new Error('Uploaded release assets do not match the complete installer set');
  await verifyTag(info.tag, sha);
  await api(`releases/${release.id}`, 'PATCH', {
    draft: false,
    body,
    prerelease: info.prerelease,
    make_latest: info.prerelease ? 'false' : 'legacy',
  });
  if (process.env.GITHUB_STEP_SUMMARY)
    writeFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `Published RimR ${info.tag} from ${sha}.\n\n${body}`,
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(reportError);
