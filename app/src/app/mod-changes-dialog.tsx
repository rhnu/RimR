import { useLocation } from '@tanstack/react-router';
import { useContext, useEffect, useRef, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ModChangesDto } from '@/commands';
import { formatRimrError } from '@/commands/errors';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Row } from '@/components/ui/layout';
import { needsSetup } from '@/domain/workspace/config';
import { ModChangesReport } from '@/features/mod-changes/mod-changes-report';
import { startupReminder } from '@/features/mod-changes/model';
import { useCatalogSnapshot } from '@/queries/catalog';
import { useAppConfig } from '@/queries/config';
import { useLoadActiveList } from '@/queries/game-config';
import { useLibrary } from '@/queries/library';
import { useModChanges } from '@/queries/mod-changes';
import { useModChangesStore } from '@/stores/mod-changes-store';
import { useOrderDialogStore } from '@/stores/order-dialog-store';
import { useOrderDraftStore } from '@/stores/order-draft-store';
import { AppUpdaterContext } from './app-updater-context';

const toastId = 'mod-changes';

/** Observe normal order scans; only initiate a scan here when the user opens the tool. */
export function ModChangesDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: ComponentProps<typeof DialogContent>['onCloseAutoFocus'];
}) {
  const { t } = useTranslation();
  const config = useAppConfig();
  const ready = !needsSetup(config.data);
  const scan = useCatalogSnapshot({ enabled: open && ready });
  const report = useModChanges(scan.data?.scanId ?? null);
  const active = useLoadActiveList({ enabled: open && scan.isSuccess });
  const library = useLibrary({ enabled: open && active.isSuccess });
  const selected = library.data?.currentModList;
  const draftReady = useOrderDraftStore((state) => !!selected && state.draft?.id === selected.id);
  const orderPage = useLocation({ select: (location) => location.pathname === '/order' });
  const waitingForOrder = orderPage && !active.isError && !library.isError && !draftReady;
  const failed = config.isError ? config : scan.isError ? scan : report.isError ? report : null;
  const listFailed = active.isError ? active : library.isError ? library : null;
  useStartupReminder(
    scan.isSuccess && !scan.isFetching ? report.data : undefined,
    waitingForOrder,
    open,
    onOpenChange,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-3xl gap-3 p-4"
        onCloseAutoFocus={onCloseAutoFocus}
        aria-describedby={undefined}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>{t('modChanges.title')}</DialogTitle>
        </DialogHeader>
        {failed ? (
          <Row wrap role="alert" className="text-xs">
            <span className="break-all">{formatRimrError(failed.error).title}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={failed.isFetching}
              onClick={() => void failed.refetch()}
            >
              {t('common.retry')}
            </Button>
          </Row>
        ) : !ready ? (
          <p className="text-sm text-muted-foreground">{t('modChanges.setup')}</p>
        ) : !scan.data || scan.isFetching || !report.data ? (
          <output className="text-sm text-muted-foreground">{t('modChanges.loading')}</output>
        ) : (
          <ModChangesReport
            report={report.data}
            mods={scan.data.catalog.mods}
            selected={selected}
            retryList={listFailed ? () => void listFailed.refetch() : undefined}
          />
        )}
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            {t('window.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function useStartupReminder(
  report: ModChangesDto | undefined,
  waitingForOrder: boolean,
  open: boolean,
  onOpenChange: (open: boolean) => void,
) {
  const { t } = useTranslation();
  const handled = useRef(false);
  const preference = useModChangesStore((state) => state.reminder);
  const orderDialog = useOrderDialogStore((state) => state.dialog !== null);
  const updater = useContext(AppUpdaterContext);
  const blocked = orderDialog || updater?.state.open;

  useEffect(
    () => () => {
      toast.dismiss(toastId);
    },
    [report, preference],
  );
  useEffect(() => {
    if (open || blocked) toast.dismiss(toastId);
    if (!report || handled.current) return;
    if (open || !report.startup || preference === 'off') {
      handled.current = true;
      return;
    }
    if (blocked || waitingForOrder) return;
    // The order workspace can open its missing-mod dialog in this same commit.
    const frame = requestAnimationFrame(() => {
      if (useOrderDialogStore.getState().dialog) return;
      handled.current = true;
      const reminder = startupReminder(report, preference, useModChangesStore.getState().notified);
      if (!reminder) return;
      const { counts, baseline, notified } = reminder;
      toast.info(t('modChanges.notice', { count: counts.workshop + counts.local }), {
        id: toastId,
        duration: 12_000,
        description: (
          <>
            {t(`modChanges.${baseline}`)}
            <br />
            {t('modChanges.counts', counts)}
          </>
        ),
        action: { label: t('modChanges.view'), onClick: () => onOpenChange(true) },
      });
      useModChangesStore.setState({ notified });
    });
    return () => cancelAnimationFrame(frame);
  }, [report, preference, waitingForOrder, blocked, open, onOpenChange, t]);
}
