import type {
  DiagnosticCodeDto,
  DiagnosticSuppressionDto,
  DisplayAliasDto,
  ModIdentityDto,
  ModMetadataDto,
} from '@/commands';
import {
  entryDiagnosticTargets,
  type DiagnosticState,
  type DiagnosticSubject,
} from '@/domain/diagnostics/suppression';
import { displayName, labelForIdentity, resolveSourceKey } from '@/domain/mods/identity';
import type { OrderRowTarget } from '../types';

export type OrderDiagnosticTarget =
  | OrderRowTarget
  | { kind: 'source'; identity: DiagnosticSubject };

export type OrderDiagnosticScope =
  | { kind: 'mod'; name: string; identities: [DiagnosticSubject] }
  | { kind: 'selection'; identities: DiagnosticSubject[] }
  | { kind: 'group'; name: string; identities: DiagnosticSubject[] };

export type DiagnosticIgnoreShortcut = {
  code: DiagnosticCodeDto;
  rules: DiagnosticSuppressionDto[];
};

export function createDiagnosticTargets(
  diagnostics: DiagnosticState,
  modByPackageId: Map<string, ModMetadataDto>,
) {
  function installedIdentities(identities: ModIdentityDto[]) {
    return identities.map((identity) => ({
      ...identity,
      sourceKey: resolveSourceKey(identity, modByPackageId),
    }));
  }

  function identitiesFor(target: OrderDiagnosticTarget): DiagnosticSubject[] {
    if (target.kind === 'catalog') return [diagnosticIdentity(target.mod)];
    if (target.kind === 'source') return [target.identity];
    return installedIdentities(
      target.kind === 'entry' ? entryDiagnosticTargets(target.entry) : [target.identity],
    );
  }

  function ignoreShortcutsForScope(scope: OrderDiagnosticScope): DiagnosticIgnoreShortcut[] {
    if (scope.kind === 'group') return [];
    type Group = { covered: number; rules: Map<string, DiagnosticSuppressionDto> };
    const groups = new Map<DiagnosticCodeDto, Group>();
    for (const identity of scope.identities) {
      const coveredGroups = new Set<Group>();
      for (const { diagnostic, ignored } of diagnostics.forTargets([identity])) {
        const { code, suppression } = diagnostic;
        if (ignored || !suppression) continue;
        const group = groups.get(code) ?? { covered: 0, rules: new Map() };
        group.rules.set(suppression.key, suppression);
        groups.set(code, group);
        coveredGroups.add(group);
      }
      for (const group of coveredGroups) group.covered += 1;
    }
    return [...groups]
      .filter(([, group]) => group.covered === scope.identities.length)
      .sort(([a, left], [b, right]) => right.rules.size - left.rules.size || a.localeCompare(b))
      .slice(0, 3)
      .map(([code, group]) => ({ code, rules: [...group.rules.values()] }));
  }

  return {
    forTarget: (target: OrderDiagnosticTarget) => diagnostics.forTargets(identitiesFor(target)),
    forScope: (scope: OrderDiagnosticScope) => diagnostics.forTargets(scope.identities),
    ignoreShortcutsForScope,
    scopeForTarget(
      target: OrderDiagnosticTarget,
      selectedTargets: readonly OrderRowTarget[],
      aliases: DisplayAliasDto[],
    ): OrderDiagnosticScope | null {
      if (target.kind === 'entry' && target.entry.kind === 'separator') return null;
      const selection = selectedTargets.filter(
        (row) => row.kind !== 'entry' || row.entry.kind !== 'separator',
      );
      if (selection.length > 1) {
        const identities = selection.flatMap(identitiesFor);
        if (identities.length > 0) return { kind: 'selection', identities };
      }
      if (target.kind === 'entry' && target.entry.kind === 'group') {
        return { kind: 'group', name: target.entry.name, identities: identitiesFor(target) };
      }
      const [identity] = identitiesFor(target);
      if (!identity) return null;
      const name =
        target.kind === 'catalog'
          ? displayName(target.mod, aliases)
          : labelForIdentity(identity, aliases, modByPackageId);
      return { kind: 'mod', name, identities: [identity] };
    },
  };
}

function diagnosticIdentity(mod: ModMetadataDto): DiagnosticSubject {
  return { packageId: mod.loadId ?? mod.packageId, sourceKey: mod.sourceKey };
}
