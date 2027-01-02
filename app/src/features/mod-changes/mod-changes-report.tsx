import { FilePenLine, FolderDown, FolderMinus, FolderOpen, PackageOpen } from 'lucide-react';
import { useMemo, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModChangeDto, ModChangesDto, ModListDto, ModMetadataDto } from '@/commands';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuLabel,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Col, Row } from '@/components/ui/layout';
import { modsByCatalogKey, sourceCatalogItemKey } from '@/domain/mods/catalog';
import { OpenModActionsMenuItems } from '@/features/order/ui/open-mod-actions-menu-items';
import { useOpenModFolder, useOpenSteamWorkshopPage } from '@/queries/native';
import { useModChangesStore } from '@/stores/mod-changes-store';
import { useOrderDraftStore } from '@/stores/order-draft-store';
import {
  changeGroups,
  comparison,
  enabledSources,
  groupChanges,
  type ChangeBaseline,
  type GroupedChanges,
} from './model';
import { ReportFilters } from './report-filters';

const groupIcons = {
  workshop: PackageOpen,
  local: FilePenLine,
  added: FolderDown,
  removed: FolderMinus,
};

type ReportProps = {
  report: ModChangesDto;
  mods: ModMetadataDto[];
  selected: ModListDto | undefined;
  retryList: (() => void) | undefined;
};

export function ModChangesReport({ report, mods, selected, retryList }: ReportProps) {
  const { t, i18n } = useTranslation();
  const [requested, setRequested] = useState<ChangeBaseline>(() =>
    useModChangesStore.getState().reminder === 'rimr' ? 'rimr' : 'game',
  );
  const [enabledOnly, setEnabledOnly] = useState(false);
  const draft = useOrderDraftStore((state) => state.draft);
  const enabled = useMemo(() => enabledSources(mods, draft, selected), [mods, draft, selected]);
  const installed = useMemo(() => modsByCatalogKey(mods), [mods]);
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    [i18n.language],
  );
  const { baseline, field, at } = comparison(report, requested);
  const groups = groupChanges(report.changes, field, enabledOnly ? enabled : null);
  const empty = changeGroups.every((key) => groups[key].length === 0);
  const { mutate: openFolder } = useOpenModFolder();
  const { mutate: openWorkshop } = useOpenSteamWorkshopPage();
  const actions: SourceActions = {
    onOpenModFolder: (sourceKey) => openFolder({ sourceKey }),
    onOpenSteamWorkshopPage: (sourceKey, target) => openWorkshop({ sourceKey, target }),
  };

  return (
    <Col className="text-xs">
      <ReportFilters
        baseline={baseline}
        gameAvailable={report.gameStartedAtMs !== null}
        since={at === null ? null : format.format(at)}
        enabledOnly={enabledOnly}
        hasList={enabled !== null}
        onBaseline={setRequested}
        onEnabledOnly={setEnabledOnly}
      />
      {at === null ? (
        <p className="text-muted-foreground">{t('modChanges.noBaseline')}</p>
      ) : requested !== baseline ? (
        <p className="text-muted-foreground">{t('modChanges.fallback')}</p>
      ) : null}
      {report.incomplete ? (
        <output className="text-warning">{t('modChanges.incomplete')}</output>
      ) : null}
      {!enabled && retryList ? (
        <Row wrap role="alert">
          {t('modChanges.listUnavailable')}
          <Button variant="outline" size="sm" onClick={retryList}>
            {t('common.retry')}
          </Button>
        </Row>
      ) : null}
      {empty ? (
        at !== null ? (
          <p className="py-3 text-muted-foreground">
            {t(enabledOnly ? 'modChanges.noEnabled' : 'modChanges.empty')}
          </p>
        ) : null
      ) : (
        <ChangeSections
          groups={groups}
          field={field}
          installed={installed}
          enabled={enabled}
          format={format}
          actions={actions}
        />
      )}
    </Col>
  );
}

function ChangeSections({
  groups,
  field,
  installed,
  enabled,
  format,
  actions,
}: {
  groups: GroupedChanges;
  field: 'sinceGame' | 'sinceRimr';
  installed: ReadonlyMap<string, ModMetadataDto>;
  enabled: ReadonlySet<string> | null;
  format: Intl.DateTimeFormat;
  actions: SourceActions;
}) {
  const { t } = useTranslation();
  return (
    <div className="max-h-[55vh] min-h-0 overflow-y-auto rounded-slight border border-border">
      {changeGroups.map((key) => {
        const rows = groups[key];
        if (rows.length === 0) return null;
        const Icon = groupIcons[key];
        return (
          <Col asChild key={key} gap={0}>
            <section>
              <Row
                asChild
                gap={1.5}
                className="min-h-7 border-b border-border bg-muted px-2 font-semibold"
              >
                <h3>
                  <Icon aria-hidden="true" className="size-4" />
                  {t(`modChanges.group.${key}`, { count: rows.length })}
                </h3>
              </Row>
              <ul className="divide-y divide-border">
                {rows.map((change) => (
                  <ChangeRow
                    key={change.sourceKey}
                    change={change}
                    mod={installed.get(sourceCatalogItemKey(change.sourceKey))}
                    enabled={enabled?.has(change.sourceKey)}
                    uncertain={change[field] === 'uncertain'}
                    format={format}
                    actions={actions}
                  />
                ))}
              </ul>
            </section>
          </Col>
        );
      })}
    </div>
  );
}

function ChangeTime({
  time,
  workshop,
  uncertain,
}: {
  time: string | null;
  workshop: boolean;
  uncertain: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Col gap={0} className="w-40 text-right tabular-nums">
      {time ? (
        <span title={t(workshop ? 'order.metadata.workshopUpdatedAt' : 'modChanges.fileTime')}>
          {time}
        </span>
      ) : null}
      {uncertain ? (
        <span className="text-warning">{t('modChanges.uncertain')}</span>
      ) : !time ? (
        <span className="text-muted-foreground">{t('modChanges.unknownTime')}</span>
      ) : null}
    </Col>
  );
}

type SourceActions = Pick<
  ComponentProps<typeof OpenModActionsMenuItems>,
  'onOpenModFolder' | 'onOpenSteamWorkshopPage'
>;

function ChangeRow({
  change,
  mod,
  enabled,
  uncertain,
  format,
  actions,
}: {
  change: ModChangeDto;
  mod: ModMetadataDto | undefined;
  enabled: boolean | undefined;
  uncertain: boolean;
  format: Intl.DateTimeFormat;
  actions: SourceActions;
}) {
  const { t } = useTranslation();
  const { name, packageId, changedAtMs, sourceKind, kind } = change;
  const installed = kind !== 'removed' && mod;
  const row = (
    <Row
      asChild
      className="min-h-9 px-2 py-1 hover:bg-accent focus-within:bg-accent data-[state=open]:bg-accent"
    >
      <li>
        {installed ? (
          <button
            type="button"
            className="p-1 focus-visible:outline-ring"
            title={t('order.context.openModFolder')}
            aria-label={`${t('order.context.openModFolder')}: ${name || packageId}`}
            onClick={() => actions.onOpenModFolder(installed.sourceKey)}
          >
            <FolderOpen aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <Col gap={0} className="flex-1" title={mod?.path ?? change.sourceKey}>
          {name ? (
            <span className="truncate font-medium" title={name}>
              {name}
            </span>
          ) : null}
          <span className="truncate font-mono text-muted-foreground" title={packageId}>
            {packageId}
          </span>
        </Col>
        {kind !== 'updated' ? <span>{t(`catalog.filter.${sourceKind}`)}</span> : null}
        {enabled !== undefined && kind !== 'removed' ? (
          <span className="w-20 text-right text-muted-foreground">
            {t(enabled ? 'modChanges.enabled' : 'modChanges.disabled')}
          </span>
        ) : null}
        <ChangeTime
          time={changedAtMs === null ? null : format.format(changedAtMs)}
          workshop={sourceKind === 'workshop'}
          uncertain={uncertain}
        />
      </li>
    </Row>
  );
  if (!installed) return row;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{row}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel className="max-w-[60vw] truncate" title={installed.path}>
          {installed.path}
        </ContextMenuLabel>
        <OpenModActionsMenuItems mod={installed} {...actions} trailingSeparator={false} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
