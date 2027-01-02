import type { DisplayAliasDto, ModMetadataDto } from '@/commands';
import { useOrderDialogStore } from '@/stores/order-dialog-store';
import { isOrderDialog } from '../types';
import { MissingModsDialog } from '../ui/missing-mods-dialog';
import { OrderDialogView } from '../ui/order-dialog-view';
import type { OrderEditActions } from './workspace-types';

type OrderWorkspaceDialogProps = {
  modByPackageId: Map<string, ModMetadataDto>;
  aliases: DisplayAliasDto[];
  onSubmit: OrderEditActions['handleDialogSubmit'];
};

export function OrderWorkspaceDialog({
  aliases,
  modByPackageId,
  onSubmit,
}: OrderWorkspaceDialogProps) {
  const dialog = useOrderDialogStore((state) =>
    isOrderDialog(state.dialog) ? state.dialog : null,
  );
  const close = useOrderDialogStore((state) => state.close);
  const updateValue = useOrderDialogStore((state) => state.updateValue);
  if (dialog?.kind === 'missingMods') {
    return (
      <MissingModsDialog
        entries={dialog.entries}
        aliases={aliases}
        onClose={close}
        onResolve={(remove) => onSubmit(dialog, remove)}
      />
    );
  }
  return (
    <OrderDialogView
      modByPackageId={modByPackageId}
      dialog={dialog}
      onSubmit={onSubmit}
      onClose={close}
      onValueChange={updateValue}
    />
  );
}
