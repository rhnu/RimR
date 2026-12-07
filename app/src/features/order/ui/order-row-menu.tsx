import { Copy, EyeOff, ListChecks, Unlink } from 'lucide-react';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import type {
  DiagnosticIgnoreShortcut,
  OrderDiagnosticScope,
  OrderDiagnosticTarget,
} from '../model/diagnostic-targets';
import type { DiagnosticActions } from './diagnostic-report';
import type { WorkshopUnsubscribeScope } from '../model/workshop-unsubscribe';
import type { OpenWorkshopCopy, WorkshopCopyTarget } from '../model/workshop-copy';
import type { OrderRowTarget } from '../types';

export type RowDiagnosticNavigation = {
  scopeForTarget: (target: OrderDiagnosticTarget, rowId?: string) => OrderDiagnosticScope | null;
  openScope: (scope: OrderDiagnosticScope, trigger: HTMLElement | null) => void;
  ignoreShortcutsForScope: (scope: OrderDiagnosticScope) => DiagnosticIgnoreShortcut[];
  actions: Pick<DiagnosticActions, 'pending' | 'ready' | 'suppress'>;
};

type RowWorkshopUnsubscribe = {
  scopeForTarget: (target: OrderRowTarget, rowId?: string) => WorkshopUnsubscribeScope | null;
  open: (scope: WorkshopUnsubscribeScope, trigger: HTMLElement | null) => void;
};

export type OrderRowMenuActions = {
  diagnostics: RowDiagnosticNavigation;
  workshopUnsubscribe: RowWorkshopUnsubscribe;
  workshopCopy: {
    targetForRow: (target: OrderRowTarget) => WorkshopCopyTarget | null;
    open: OpenWorkshopCopy;
  };
};

type OrderRowMenuProps = {
  children: ReactNode;
  trigger: ReactElement;
  target: OrderRowTarget;
  rowId?: string;
  actions: OrderRowMenuActions;
  onOpen?: () => void;
};

export function OrderRowMenu({
  children,
  trigger,
  target,
  rowId,
  actions,
  onOpen,
}: OrderRowMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const copyTarget = open ? actions.workshopCopy.targetForRow(target) : null;
  const triggerRef = useRef<HTMLSpanElement>(null);
  const focusOrigin = useRef<HTMLElement | null>(null);
  const pendingAction = useRef<(() => void) | null>(null);

  return (
    <ContextMenu
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          const row = triggerRef.current;
          const focused = document.activeElement;
          focusOrigin.current =
            focused instanceof HTMLElement && row?.contains(focused) ? focused : row;
          onOpen?.();
        }
        setOpen(nextOpen);
      }}
    >
      <ContextMenuTrigger asChild ref={triggerRef}>
        {trigger}
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          const action = pendingAction.current;
          if (!action) return;
          pendingAction.current = null;
          // Release the menu's focus trap before opening a dialog.
          event.preventDefault();
          action();
        }}
      >
        <DiagnosticMenuItems
          target={target}
          rowId={rowId}
          navigation={actions.diagnostics}
          onSelect={(scope) => {
            pendingAction.current = () => actions.diagnostics.openScope(scope, focusOrigin.current);
          }}
        />
        {children}
        {copyTarget && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onSelect={() => {
                pendingAction.current = () =>
                  actions.workshopCopy.open(copyTarget, focusOrigin.current);
              }}
            >
              <Copy aria-hidden="true" className="size-4" />
              {t('order.workshopCopy.title')}
            </ContextMenuItem>
          </>
        )}
        <WorkshopUnsubscribeMenuItem
          target={target}
          rowId={rowId}
          action={actions.workshopUnsubscribe}
          onSelect={(scope) => {
            pendingAction.current = () =>
              actions.workshopUnsubscribe.open(scope, focusOrigin.current);
          }}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

function WorkshopUnsubscribeMenuItem({
  target,
  rowId,
  action,
  onSelect,
}: {
  target: OrderRowTarget;
  rowId?: string;
  action: RowWorkshopUnsubscribe;
  onSelect: (scope: WorkshopUnsubscribeScope) => void;
}) {
  const { t } = useTranslation();
  const scope = action.scopeForTarget(target, rowId);
  if (!scope) return null;
  return (
    <>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={() => onSelect(scope)}>
        <Unlink aria-hidden="true" className="size-4" />
        {t('order.unsubscribe.menu', { count: scope.targets.length })}
      </ContextMenuItem>
    </>
  );
}

function DiagnosticMenuItems({
  target,
  rowId,
  navigation,
  onSelect,
}: {
  target: OrderDiagnosticTarget;
  rowId?: string;
  navigation: RowDiagnosticNavigation;
  onSelect: (scope: OrderDiagnosticScope) => void;
}) {
  const { t } = useTranslation();
  const scope = navigation.scopeForTarget(target, rowId);
  if (!scope) return null;
  const { actions } = navigation;
  const shortcuts = navigation.ignoreShortcutsForScope(scope);
  return (
    <>
      <ContextMenuItem onSelect={() => onSelect(scope)}>
        <ListChecks aria-hidden="true" className="size-4" />
        {t('order.validation.view')}
      </ContextMenuItem>
      {shortcuts.map(({ code, rules }) => (
        <ContextMenuItem
          key={code}
          disabled={actions.pending || !actions.ready}
          onSelect={() => void actions.suppress(rules)}
        >
          <EyeOff aria-hidden="true" className="size-4" />
          {t('order.validation.quickIgnore', {
            type: t(`suppression.types.${code}`),
            count: rules.length,
          })}
        </ContextMenuItem>
      ))}
      <ContextMenuSeparator />
    </>
  );
}
