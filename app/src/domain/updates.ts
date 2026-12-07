import type { Locale } from '@/i18n';

/** Use the default notes when a manifest omits the requested translation. */
export function selectUpdateNotes(
  notesByLocale: unknown,
  locale: Locale,
  fallback?: string,
): string | undefined {
  if (typeof notesByLocale !== 'object' || notesByLocale === null) return fallback;
  const notes = (notesByLocale as Partial<Record<Locale, unknown>>)[locale];
  return typeof notes === 'string' && notes.trim() ? notes : fallback;
}

/** Only bundles supported by RimR's updater may replace the running application. */
export function supportsUpdateInstall(bundleType: string): boolean {
  return ['nsis', 'app', 'appimage'].includes(bundleType);
}

export function downloadPercent(downloaded: number, total: number | undefined): number | undefined {
  return total && total > 0 ? Math.min(100, Math.max(0, (downloaded / total) * 100)) : undefined;
}
