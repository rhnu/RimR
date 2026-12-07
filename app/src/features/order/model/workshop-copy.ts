import type { ModMetadataDto } from '@/commands';
import { confirmedSource, resolveInstalledMod } from '@/domain/mods/identity';
import type { OrderRowTarget } from '../types';

export type WorkshopCopyTarget = ModMetadataDto & { workshopFileId: string };
export type OpenWorkshopCopy = (
  mod: WorkshopCopyTarget,
  origin: HTMLElement | null,
  fallbackOrigin?: HTMLElement | null,
) => void;

export function isWorkshopCopyTarget(mod: ModMetadataDto | undefined): mod is WorkshopCopyTarget {
  return Boolean(mod?.valid && mod.sourceKind === 'workshop' && mod.workshopFileId);
}

/** An action on a row copies the individual installation under that menu. */
export function workshopCopyTargetForRow(
  target: OrderRowTarget,
  mods: ReadonlyMap<string, ModMetadataDto>,
): WorkshopCopyTarget | null {
  if (target.kind === 'catalog') return isWorkshopCopyTarget(target.mod) ? target.mod : null;
  const identity =
    target.kind === 'mod'
      ? target.identity
      : target.entry.kind === 'mod'
        ? target.entry.identity
        : null;
  const mod = identity ? confirmedSource(resolveInstalledMod(identity, mods)) : undefined;
  return isWorkshopCopyTarget(mod) ? mod : null;
}
