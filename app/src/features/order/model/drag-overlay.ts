import type {
  DisplayAliasDto,
  ModIdentityDto,
  ModListEntryDto,
  ModMetadataDto,
  ModTagBindingDto,
  TagDefDto,
} from '@/commands';
import {
  displayName,
  identityForMod,
  labelForIdentity,
  resolveInstalledMod,
} from '@/domain/mods/identity';
import { colorsForIdentity } from '@/domain/mods/tags';
import type { DragSource } from './drag-source';

export type DragOverlayState = {
  label: string;
  count: number;
  icon?: { kind: 'group' } | { kind: 'mod'; hasAssemblies: boolean };
  colors?: string[];
};

export type DragOverlayLabels = {
  aliases: DisplayAliasDto[];
  modByPackageId: Map<string, ModMetadataDto>;
  tagDefs: TagDefDto[];
  modTags: ModTagBindingDto[];
};

/** Places the label next to the pointer, flipping each axis independently at a window edge. */
export function pointerOverlayPosition(
  pointer: { x: number; y: number },
  label: { width: number; height: number },
  viewport: { width: number; height: number },
) {
  const gap = 8;
  const right = pointer.x + gap;
  const above = pointer.y - gap - label.height;
  return {
    x: right + label.width <= viewport.width ? right : Math.max(0, pointer.x - gap - label.width),
    y: above >= 0 ? above : Math.min(pointer.y + gap, viewport.height - label.height),
  };
}

/** Projects the same dragged rows used for the drop into display data. */
export function dragOverlayForSource(
  source: DragSource | null,
  labels: DragOverlayLabels,
): DragOverlayState | null {
  if (!source) return null;
  if (source.kind === 'catalog') {
    const lead = source.mods[0] ?? source.grabbed;
    return catalogModOverlay(lead, Math.max(source.mods.length, 1), labels);
  }
  if (source.kind === 'child') return installedModOverlay(source.child.identity, 1, labels);
  if (source.kind === 'inactive-children') {
    const [lead] = source.children;
    return lead ? installedModOverlay(lead.identity, source.children.length, labels) : null;
  }
  if (source.kind === 'inactive-selection') {
    const [lead] = source.rows;
    if (!lead) return null;
    const count = source.rows.length;
    if (lead.kind === 'catalog') return catalogModOverlay(lead.mod, count, labels);
    if (lead.kind === 'child') return installedModOverlay(lead.child.identity, count, labels);
    return entryOverlay(lead.entry, count, labels);
  }
  const [lead] = source.entries;
  return lead ? entryOverlay(lead, source.entries.length, labels) : null;
}

function entryOverlay(
  lead: ModListEntryDto,
  count: number,
  labels: DragOverlayLabels,
): DragOverlayState {
  if (lead.kind === 'group') return { label: lead.name, count, icon: { kind: 'group' } };
  if (lead.kind === 'separator') return { label: lead.title, count };
  return installedModOverlay(lead.identity, count, labels);
}

function catalogModOverlay(
  mod: ModMetadataDto,
  count: number,
  labels: DragOverlayLabels,
): DragOverlayState {
  return modOverlay(
    identityForMod(mod),
    displayName(mod, labels.aliases),
    count,
    mod.hasAssemblies,
    labels,
  );
}

function installedModOverlay(
  identity: ModIdentityDto,
  count: number,
  labels: DragOverlayLabels,
): DragOverlayState {
  const mod = resolveInstalledMod(identity, labels.modByPackageId);
  return modOverlay(
    mod ? identityForMod(mod) : identity,
    labelForIdentity(identity, labels.aliases, labels.modByPackageId),
    count,
    mod?.hasAssemblies ?? false,
    labels,
  );
}

function modOverlay(
  identity: ModIdentityDto,
  label: string,
  count: number,
  hasAssemblies: boolean,
  { tagDefs, modTags }: DragOverlayLabels,
): DragOverlayState {
  return {
    label,
    count,
    icon: { kind: 'mod', hasAssemblies },
    colors: colorsForIdentity(modTags, tagDefs, identity),
  };
}
