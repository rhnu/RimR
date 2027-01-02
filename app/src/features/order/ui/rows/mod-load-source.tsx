import { useTranslation } from 'react-i18next';
import type { ModMetadataDto } from '@/commands';

export function ModLoadSource({
  mod,
  missing = mod === undefined,
}: {
  mod: ModMetadataDto | undefined;
  missing?: boolean;
}) {
  const { t } = useTranslation();
  if (missing) return <span className="ml-2 text-xs text-destructive">{t('order.missing')}</span>;
  if (!mod?.loadId || (mod.loadId === mod.packageId && !mod.candidateLoadId)) return null;
  return (
    <span className="ml-1.5 text-xs text-muted-foreground" title={mod.loadId}>
      {t(
        mod.candidateLoadId
          ? 'order.inspector.sourceUncertain'
          : `diagnostics.sources.${mod.sourceKind}`,
      )}
    </span>
  );
}
