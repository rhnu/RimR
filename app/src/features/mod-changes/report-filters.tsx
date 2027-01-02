import { useTranslation } from 'react-i18next';
import { Row } from '@/components/ui/layout';
import type { ChangeBaseline } from './model';

export function ReportFilters({
  baseline,
  gameAvailable,
  since,
  enabledOnly,
  hasList,
  onBaseline,
  onEnabledOnly,
}: {
  baseline: ChangeBaseline;
  gameAvailable: boolean;
  since: string | null;
  enabledOnly: boolean;
  hasList: boolean;
  onBaseline: (baseline: ChangeBaseline) => void;
  onEnabledOnly: (enabledOnly: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Row wrap className="shrink-0">
      <select
        aria-label={t('modChanges.baseline')}
        className="h-8 max-w-full border border-input-border bg-background px-2 focus-visible:ring-1 focus-visible:ring-ring"
        value={baseline}
        onChange={(event) => onBaseline(event.target.value as ChangeBaseline)}
      >
        <option value="game" disabled={!gameAvailable}>
          {t('modChanges.game')}
        </option>
        <option value="rimr">{t('modChanges.rimr')}</option>
      </select>
      {since !== null ? <span className="tabular-nums text-muted-foreground">{since}</span> : null}
      <Row asChild className="ml-auto">
        <label>
          <input
            type="checkbox"
            className="accent-primary"
            disabled={!hasList}
            checked={enabledOnly && hasList}
            onChange={(event) => onEnabledOnly(event.target.checked)}
          />
          {t('modChanges.enabledOnly')}
        </label>
      </Row>
    </Row>
  );
}
