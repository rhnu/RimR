import { isCancelledError } from '@tanstack/react-query';
import { useCallback, useRef, useState, type RefObject } from 'react';
import type { WorkshopUnsubscribeResultDto } from '@/commands';
import { formatRimrError, type FormattedError } from '@/commands/errors';
import { useUnsubscribeWorkshopItems } from '@/queries/workshop';
import type { WorkshopUnsubscribeScope } from '../model/workshop-unsubscribe';

export type WorkshopUnsubscribeOutcome =
  | { kind: 'result'; result: WorkshopUnsubscribeResultDto }
  | { kind: 'error'; error: FormattedError };

export function useWorkshopUnsubscribe(fallbackFocus: RefObject<HTMLElement | null>) {
  const mutation = useUnsubscribeWorkshopItems();
  const [scope, setScope] = useState<WorkshopUnsubscribeScope | null>(null);
  const [outcome, setOutcome] = useState<WorkshopUnsubscribeOutcome | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const requestPhase = useRef<'ready' | 'submitting' | 'complete'>('ready');

  const open = useCallback((nextScope: WorkshopUnsubscribeScope, origin: HTMLElement | null) => {
    if (requestPhase.current === 'submitting') return;
    requestPhase.current = 'ready';
    trigger.current = origin;
    setScope(nextScope);
    setOutcome(null);
  }, []);

  function close() {
    if (requestPhase.current !== 'submitting') setScope(null);
  }

  async function confirm() {
    if (!scope || requestPhase.current !== 'ready') return;
    requestPhase.current = 'submitting';
    try {
      const result = await mutation.mutateAsync({
        sourceKeys: scope.targets.map(({ sourceKey }) => sourceKey),
      });
      setOutcome({ kind: 'result', result });
    } catch (error) {
      if (isCancelledError(error)) setScope(null);
      else setOutcome({ kind: 'error', error: formatRimrError(error) });
    } finally {
      requestPhase.current = 'complete';
    }
  }

  function restoreFocus() {
    const origin = trigger.current?.isConnected ? trigger.current : fallbackFocus.current;
    origin?.focus({ preventScroll: true });
  }

  return {
    open,
    dialogProps: {
      scope,
      outcome,
      pending: mutation.isPending,
      onClose: close,
      onConfirm: () => void confirm(),
      onRestoreFocus: restoreFocus,
    },
  };
}
