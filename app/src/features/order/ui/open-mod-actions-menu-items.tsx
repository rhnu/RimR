import { FileCog, FolderOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ModMetadataDto, SteamWorkshopOpenTarget } from '@/commands';
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu';
import { SteamWorkshopMenuItems } from '@/features/order/ui/steam-workshop-menu-items';
import { useModSettingsFiles, useOpenModSettingsFile } from '@/queries/native';

type OpenModActionsMenuItemsProps = {
  mod: ModMetadataDto | undefined;
  onOpenModFolder: (sourceKey: string) => void;
  onOpenSteamWorkshopPage: (sourceKey: string, target: SteamWorkshopOpenTarget) => void;
  trailingSeparator?: boolean;
};

export function OpenModActionsMenuItems({
  mod,
  onOpenModFolder,
  onOpenSteamWorkshopPage,
  trailingSeparator = true,
}: OpenModActionsMenuItemsProps) {
  const { t } = useTranslation();
  if (!mod) return null;
  const { sourceKey, sourceKind } = mod;
  return (
    <>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => onOpenModFolder(sourceKey)}>
        <FolderOpen className="size-4" />
        {t('order.context.openModFolder')}
      </ContextMenuItem>
      <ModSettingsMenuItem sourceKey={sourceKey} />
      <SteamWorkshopMenuItems
        sourceKey={sourceKind === 'workshop' ? sourceKey : null}
        onOpenSteamWorkshopPage={onOpenSteamWorkshopPage}
      />
      {trailingSeparator ? <ContextMenuSeparator /> : null}
    </>
  );
}

function ModSettingsMenuItem({ sourceKey }: { sourceKey: string }) {
  const { t } = useTranslation();
  const { data: files = [] } = useModSettingsFiles(sourceKey);
  const { mutate: open } = useOpenModSettingsFile();
  const label = (
    <>
      <FileCog aria-hidden="true" className="size-4" />
      {t('order.context.openModSettingsFile')}
    </>
  );
  if (files.length > 1) {
    return (
      <ContextMenuSub>
        <ContextMenuSubTrigger>{label}</ContextMenuSubTrigger>
        <ContextMenuSubContent>
          {files.map((fileName) => (
            <ContextMenuItem key={fileName} onSelect={() => open({ sourceKey, fileName })}>
              <span className="max-w-[65vw] truncate" title={fileName}>
                {fileName}
              </span>
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
    );
  }
  const [fileName] = files;
  return (
    <ContextMenuItem
      disabled={!fileName}
      onSelect={() => fileName && open({ sourceKey, fileName })}
    >
      {label}
    </ContextMenuItem>
  );
}
