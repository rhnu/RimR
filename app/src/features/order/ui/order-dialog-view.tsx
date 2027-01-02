import { useTranslation } from 'react-i18next';
import type { ModMetadataDto } from '@/commands';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DialogForm } from '@/components/ui/dialog-form';
import { Input } from '@/components/ui/input';
import { OrderDiffBody } from '@/features/order/ui/order-diff-view';
import type { OrderFormDialog } from '@/features/order/types';

export function OrderDialogView({
  dialog,
  modByPackageId,
  onSubmit,
  onClose,
  onValueChange,
}: {
  dialog: OrderFormDialog | null;
  modByPackageId: Map<string, ModMetadataDto>;
  onSubmit: (dialog: OrderFormDialog) => void;
  onClose: () => void;
  onValueChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const open = dialog !== null;
  const model = dialog ? getOrderDialogViewModel(dialog) : null;
  const dialogClassName = dialog?.kind === 'diffConfirm' ? 'sm:max-w-3xl' : undefined;
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className={dialogClassName}>
        {model ? (
          <DialogHeader>
            <DialogTitle>{t(model.titleKey)}</DialogTitle>
            <DialogDescription>{t(model.descriptionKey)}</DialogDescription>
          </DialogHeader>
        ) : null}
        <DialogForm
          className="flex-1"
          onCancel={onClose}
          onSubmit={() => dialog && onSubmit(dialog)}
          submitLabel={t(model?.submitLabelKey ?? 'common.save')}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            {dialog && 'value' in dialog ? (
              <Input value={dialog.value} onChange={(event) => onValueChange(event.target.value)} />
            ) : null}
            {dialog?.kind === 'diffConfirm' ? (
              <OrderDiffBody diff={dialog.diff} modByPackageId={modByPackageId} />
            ) : null}
          </div>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

type DialogTitleKey =
  | 'order.dialog.editAliasTitle'
  | 'order.dialog.createGroupTitle'
  | 'order.dialog.renameGroupTitle'
  | 'order.dialog.addSeparatorTitle'
  | 'order.dialog.renameSeparatorTitle'
  | 'order.dialog.syncFromGameTitle'
  | 'order.dialog.syncFromSaveTitle'
  | 'order.dialog.applyToGameTitle'
  | 'order.dialog.discardDraftTitle';

type DialogDescriptionKey =
  | 'order.dialog.syncFromGameDesc'
  | 'order.dialog.syncFromSaveDesc'
  | 'order.dialog.applyToGameDesc'
  | 'order.dialog.discardDraftDesc'
  | 'order.dialog.editDesc';

type DialogSubmitLabelKey =
  | 'common.save'
  | 'order.apply'
  | 'order.discardDraft'
  | 'order.syncFromGame'
  | 'order.syncFromSave';

function getOrderDialogViewModel(dialog: OrderFormDialog) {
  return {
    titleKey: dialogTitleKey(dialog),
    descriptionKey: dialogDescriptionKey(dialog),
    submitLabelKey: dialogSubmitLabelKey(dialog),
  };
}

function dialogTitleKey(dialog: OrderFormDialog): DialogTitleKey {
  switch (dialog.kind) {
    case 'editAlias':
      return 'order.dialog.editAliasTitle';
    case 'createActiveGroup':
    case 'createInactiveGroup':
      return 'order.dialog.createGroupTitle';
    case 'renameGroup':
      return 'order.dialog.renameGroupTitle';
    case 'addSeparator':
      return 'order.dialog.addSeparatorTitle';
    case 'renameSeparator':
      return 'order.dialog.renameSeparatorTitle';
    case 'diffConfirm':
      return dialog.action === 'syncFromGame'
        ? 'order.dialog.syncFromGameTitle'
        : dialog.action === 'syncFromSave'
          ? 'order.dialog.syncFromSaveTitle'
          : 'order.dialog.applyToGameTitle';
    case 'discardDraft':
      return 'order.dialog.discardDraftTitle';
  }
}

function dialogDescriptionKey(dialog: OrderFormDialog): DialogDescriptionKey {
  switch (dialog.kind) {
    case 'diffConfirm':
      return dialog.action === 'syncFromGame'
        ? 'order.dialog.syncFromGameDesc'
        : dialog.action === 'syncFromSave'
          ? 'order.dialog.syncFromSaveDesc'
          : 'order.dialog.applyToGameDesc';
    case 'discardDraft':
      return 'order.dialog.discardDraftDesc';
    default:
      return 'order.dialog.editDesc';
  }
}

function dialogSubmitLabelKey(dialog: OrderFormDialog): DialogSubmitLabelKey {
  switch (dialog.kind) {
    case 'diffConfirm':
      return dialog.action === 'syncFromGame'
        ? 'order.syncFromGame'
        : dialog.action === 'syncFromSave'
          ? 'order.syncFromSave'
          : 'order.apply';
    case 'discardDraft':
      return 'order.discardDraft';
    default:
      return 'common.save';
  }
}
