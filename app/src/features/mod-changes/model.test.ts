import { describe, expect, it } from 'vitest';
import type { ModChangeDto, ModChangesDto } from '@/commands';
import { baseModList, mod } from '@/domain/mod-list/test-fixtures';
import { comparison, enabledSources, groupChanges, startupReminder } from './model';

const local: ModChangeDto = {
  sourceKey: 'local:sample',
  sourceKind: 'local',
  packageId: 'sample',
  name: 'Sample',
  eventId: 'a',
  kind: 'updated',
  changedAtMs: null,
  sinceGame: 'yes',
  sinceRimr: 'yes',
};
const workshop: ModChangeDto = { ...local, sourceKey: 'workshop:1', sourceKind: 'workshop' };

function report(...changes: ModChangeDto[]): ModChangesDto {
  return {
    gameStartedAtMs: 10,
    previousStartedAtMs: 20,
    startedAtMs: 30,
    startup: true,
    incomplete: false,
    changes,
  };
}

describe('recent mod changes', () => {
  it('remembers each copy independently across comparisons and only notifies on fresh events', () => {
    const first = startupReminder(report(local), 'game', {});
    const next = startupReminder(report(local, workshop), 'rimr', first!.notified);
    expect(next?.counts).toEqual({ workshop: 1, local: 0 });
    expect(startupReminder(report(local, workshop), 'game', next!.notified)).toBeNull();
    const changed = report({ ...local, eventId: 'b' }, workshop);
    expect(startupReminder({ ...changed, startup: false }, 'game', next!.notified)).toBeNull();
    expect(startupReminder(changed, 'game', next!.notified)?.counts).toEqual({
      workshop: 0,
      local: 1,
    });
  });

  it('falls back to the last RimR launch without treating unknown timing as confirmed', () => {
    const input = {
      ...report({ ...local, sinceGame: 'no' }, { ...workshop, sinceRimr: 'uncertain' }),
      gameStartedAtMs: null,
    };
    expect(comparison(input, 'game')).toMatchObject({ baseline: 'rimr', at: 20 });
    expect(startupReminder(input, 'game', {})?.counts).toEqual({ workshop: 0, local: 1 });
    expect(startupReminder({ ...input, previousStartedAtMs: null }, 'game', {})).toBeNull();
  });

  it('keeps uncertain changes, installations and removals in the report only', () => {
    const uncertain = { ...local, sinceGame: 'uncertain' } as const;
    const added = { ...workshop, kind: 'added' } as const;
    const removed = { ...local, sourceKey: 'local:old', kind: 'removed' } as const;
    const input = report(uncertain, added, removed, {
      ...local,
      sourceKey: 'local:older',
      sinceGame: 'no',
    });
    expect(startupReminder(input, 'game', {})).toBeNull();
    expect(groupChanges(input.changes, 'sinceGame', null)).toEqual({
      local: [uncertain],
      workshop: [],
      added: [added],
      removed: [removed],
    });
  });

  it('filters by the exact enabled copy in a collapsed draft group or the selected saved list', () => {
    const mods = [
      mod('sample', 'Local'),
      mod('sample', 'Workshop', {
        sourceKind: 'workshop',
        sourceKey: workshop.sourceKey,
        loadId: 'sample_steam',
      }),
    ];
    const saved = baseModList([
      { kind: 'mod', id: 'a', active: true, identity: { packageId: 'sample' } },
    ]);
    const draft = baseModList([
      {
        kind: 'group',
        id: 'g',
        name: 'Group',
        collapsed: true,
        entries: [
          { id: 'a', active: false, identity: { packageId: 'sample' } },
          { id: 'b', active: true, identity: { packageId: 'sample_steam' } },
        ],
      },
    ]);
    const filter = enabledSources(mods, draft, saved);
    expect(groupChanges([local, workshop], 'sinceGame', filter)).toEqual({
      workshop: [workshop],
      local: [],
      added: [],
      removed: [],
    });
    expect(enabledSources(mods, draft, { ...saved, id: 'other' })).toEqual(
      new Set([local.sourceKey]),
    );
    expect(enabledSources(mods, null, saved)).toEqual(new Set([local.sourceKey]));
  });
});
