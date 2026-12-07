import { useTranslation } from 'react-i18next';
import type { ModMetadataDto } from '@/commands';

export function ModLoadSource({ mod }: { mod: ModMetadataDto | undefined }) {
  const { t } = useTranslation();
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
