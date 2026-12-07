import { describe, expect, it } from 'vitest';
import { downloadPercent, selectUpdateNotes, supportsUpdateInstall } from './updates';

describe('update notes', () => {
  it('chooses the release notes for the selected language', () => {
    const notes = { en: '- Fix loading', 'zh-CN': '- 修复加载' };

    expect(selectUpdateNotes(notes, 'zh-CN', 'Default notes')).toBe('- 修复加载');
    expect(selectUpdateNotes(notes, 'en', 'Default notes')).toBe('- Fix loading');
  });

  it('keeps default notes for older manifests and missing or invalid translations', () => {
    for (const notes of [undefined, null, { en: 'English' }, { 'zh-CN': ' ' }, { 'zh-CN': 1 }]) {
      expect(selectUpdateNotes(notes, 'zh-CN', 'Default notes')).toBe('Default notes');
    }
    expect(selectUpdateNotes(undefined, 'zh-CN')).toBeUndefined();
  });
});

describe('update installation support', () => {
  it('allows supported desktop bundles and rejects package-managed Linux installations', () => {
    for (const bundle of ['nsis', 'app', 'appimage'])
      expect(supportsUpdateInstall(bundle)).toBe(true);
    for (const bundle of ['deb', 'rpm', 'msi', 'unknown'])
      expect(supportsUpdateInstall(bundle)).toBe(false);
  });
});

describe('download progress', () => {
  it('keeps unknown download sizes indeterminate', () => {
    expect(downloadPercent(1024, undefined)).toBeUndefined();
    expect(downloadPercent(1024, 0)).toBeUndefined();
  });

  it('reports progress without exceeding completion', () => {
    expect(downloadPercent(25, 100)).toBe(25);
    expect(downloadPercent(125, 100)).toBe(100);
  });
});
