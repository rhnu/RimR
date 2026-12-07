import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorkshopUnsubscribeResultDto } from '@/commands';
import type { FormattedError } from '@/commands/errors';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { WorkshopUnsubscribeScope } from '../model/workshop-unsubscribe';
import type { WorkshopUnsubscribeOutcome } from '../hooks/use-workshop-unsubscribe';

type Props = {
  scope: WorkshopUnsubscribeScope | null;
  outcome: WorkshopUnsubscribeOutcome | null;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  onRestoreFocus: () => void;
};

export function WorkshopUnsubscribeDialog({
  scope,
  outcome,
  pending,
  onConfirm,
  onClose,
  onRestoreFocus,
}: Props) {
  const { t } = useTranslation();
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (outcome && !pending) dismiss.current?.focus();
  }, [outcome, pending]);

  return (
    <Dialog open={scope !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          dismiss.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        {scope && (
          <>
            <DialogHeader>
              <DialogTitle>
                {outcome ? t('order.unsubscribe.resultTitle') : t('order.unsubscribe.title')}
              </DialogTitle>
              <DialogDescription>
                {!outcome
                  ? t('order.unsubscribe.description', { count: scope.targets.length })
                  : t(
                      outcome.kind === 'result'
                        ? 'order.unsubscribe.resultDescription'
                        : 'order.unsubscribe.errorDescription',
                    )}
              </DialogDescription>
            </DialogHeader>
            {scope.skipped > 0 && (
              <p className="text-sm text-muted-foreground">
                {t('order.unsubscribe.skipped', { count: scope.skipped })}
              </p>
            )}
            {pending && <output>{t('order.unsubscribe.pending')}</output>}
            {outcome?.kind === 'error' && <RequestError error={outcome.error} />}
            <TargetList scope={scope} result={outcome?.kind === 'result' ? outcome.result : null} />
            <DialogFooter>
              <Button ref={dismiss} variant="outline" disabled={pending} onClick={onClose}>
                {outcome ? t('window.close') : t('common.cancel')}
              </Button>
              {!outcome && (
                <Button variant="destructive" disabled={pending} onClick={onConfirm}>
                  {t('order.unsubscribe.confirm')}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RequestError({ error }: { error: FormattedError }) {
  const { t } = useTranslation();
  const { title, description, descriptionKey } = error;
  return (
    <div role="alert" className="wrap-anywhere text-sm text-destructive">
      <p>{title}</p>
      {description ? <p className="text-xs">{description}</p> : null}
      {descriptionKey ? <p className="text-xs">{t(descriptionKey)}</p> : null}
    </div>
  );
}

function TargetList({
  scope,
  result,
}: {
  scope: WorkshopUnsubscribeScope;
  result: WorkshopUnsubscribeResultDto | null;
}) {
  const { t } = useTranslation();
  const items = new Map(result?.items.map((item) => [item.sourceKey, item]));
  const counts = { unsubscribed: 0, notSubscribed: 0, failed: 0, unconfirmed: 0 };
  if (result) {
    for (const { sourceKey } of scope.targets) {
      counts[items.get(sourceKey)?.status ?? 'unconfirmed'] += 1;
    }
  }
  return (
    <>
      {result && <output className="text-sm">{t('order.unsubscribe.summary', counts)}</output>}
      <ul className="max-h-80 overflow-auto border border-border text-sm">
        {scope.targets.map(({ sourceKey, publishedFileId, name }) => {
          const item = items.get(sourceKey);
          return (
            <li
              key={publishedFileId}
              className="space-y-1 border-b border-border px-2 py-1.5 last:border-b-0"
            >
              <div className="flex justify-between gap-3">
                <span className="min-w-0 wrap-anywhere font-medium">{name}</span>
                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                  {t('order.unsubscribe.workshopId', { id: publishedFileId })}
                </span>
              </div>
              {result && (
                <p className="text-xs">
                  {t(`order.unsubscribe.status.${item?.status ?? 'unconfirmed'}`)}
                </p>
              )}
              {item?.detail && (
                <p className="wrap-anywhere text-xs text-muted-foreground">{item.detail}</p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
