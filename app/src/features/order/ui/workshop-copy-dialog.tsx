import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
import { baseDisplayName } from '@/domain/mods/identity';
import type { WorkshopCopyDestination, WorkshopCopyOutcome } from '../hooks/use-workshop-copy';
import type { WorkshopCopyTarget } from '../model/workshop-copy';

export function WorkshopCopyDialog({
  target,
  destination,
  outcome,
  pending,
  onConfirm,
  onClose,
  onRestoreFocus,
}: {
  target: WorkshopCopyTarget | null;
  destination: WorkshopCopyDestination;
  outcome: WorkshopCopyOutcome | null;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const { t } = useTranslation();
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (outcome && !pending) dismiss.current?.focus();
  }, [outcome, pending]);

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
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
        {target && (
          <>
            <DialogHeader>
              <DialogTitle>{t('order.workshopCopy.title')}</DialogTitle>
              <DialogDescription>{t('order.workshopCopy.description')}</DialogDescription>
            </DialogHeader>
            <WorkshopCopyPaths target={target} destination={destination} />
            {pending && <output className="text-sm">{t('order.workshopCopy.pending')}</output>}
            {outcome?.kind === 'result' && (
              <output className="block space-y-1 text-sm wrap-anywhere">
                <span className="block">
                  {t(`order.workshopCopy.status.${outcome.result.status}`)}
                </span>
                <span className="block font-mono text-xs text-muted-foreground">
                  {outcome.result.path}
                </span>
              </output>
            )}
            {outcome?.kind === 'error' && <CopyError error={outcome.error} />}
            {outcome?.kind === 'result' && outcome.scanError && (
              <CopyError error={outcome.scanError} title={t('order.workshopCopy.scanFailed')} />
            )}
            <DialogFooter>
              <Button ref={dismiss} variant="outline" disabled={pending} onClick={onClose}>
                {outcome ? t('window.close') : t('common.cancel')}
              </Button>
              {!outcome && (
                <Button disabled={pending || destination.kind !== 'ready'} onClick={onConfirm}>
                  {t('order.workshopCopy.title')}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function WorkshopCopyPaths({
  target,
  destination,
}: {
  target: WorkshopCopyTarget;
  destination: WorkshopCopyDestination;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 text-sm wrap-anywhere">
      <div>
        <p className="font-medium">{baseDisplayName(target)}</p>
        <p className="text-xs text-muted-foreground">
          {t('order.unsubscribe.workshopId', { id: target.workshopFileId })}
        </p>
      </div>
      <dl className="space-y-1">
        <div>
          <dt className="text-xs font-medium">{t('order.workshopCopy.source')}</dt>
          <dd className="font-mono text-xs text-muted-foreground">{target.path}</dd>
        </div>
        {destination.kind === 'ready' && (
          <div>
            <dt className="text-xs font-medium">{t('order.workshopCopy.destination')}</dt>
            <dd className="font-mono text-xs text-muted-foreground">{destination.path}</dd>
          </div>
        )}
      </dl>
      {destination.kind !== 'ready' && (
        <output className="block text-xs">
          {t(`order.workshopCopy.destinationStatus.${destination.kind}`)}
        </output>
      )}
    </div>
  );
}

function CopyError({ error, title }: { error: FormattedError; title?: string }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="space-y-1 text-sm wrap-anywhere text-destructive">
      {title && <p>{title}</p>}
      <p>{error.title}</p>
      {error.description && <p className="text-xs">{error.description}</p>}
      {error.descriptionKey && <p className="text-xs">{t(error.descriptionKey)}</p>}
    </div>
  );
}
