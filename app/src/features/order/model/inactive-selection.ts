import { isPackageAddressableMod } from '@/domain/mods/catalog';
import type { OrderRowTarget } from '../types';
import type { InactiveRenderRow } from './inactive-selectors';

export function isInactiveModRow(row: InactiveRenderRow): boolean {
  return row.kind !== 'entry' || row.entry.kind === 'mod';
}

export function visibleInactiveModIds(rows: InactiveRenderRow[]): string[] {
  return rows.filter(isInactiveModRow).map((row) => row.id);
}

export function catalogModsForNewGroup(rows: InactiveRenderRow[]) {
  const mods = [];
  for (const row of rows) {
    if (row.kind !== 'catalog') return [];
    if (isPackageAddressableMod(row.mod)) mods.push(row.mod);
  }
  return mods;
}

export function inactiveRowTarget(row: InactiveRenderRow): OrderRowTarget {
  if (row.kind === 'catalog') return { kind: 'catalog', mod: row.mod };
  if (row.kind === 'child') return { kind: 'mod', identity: row.child.identity };
  return { kind: 'entry', entry: row.entry };
}
