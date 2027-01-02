import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisplayAliasDto } from '@/commands';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Col, Row } from '@/components/ui/layout';
import type { MissingMod } from '@/domain/mod-list/missing-entries';
import { findAlias } from '@/domain/mods/identity';
import { officialDisplayName } from '@/domain/mods/official-content';

type MissingModsDialogProps = {
  entries: MissingMod[];
  aliases: DisplayAliasDto[];
  onClose: () => void;
  onResolve: (removed: ReadonlySet<string>) => void;
};

export function MissingModsDialog({
  entries,
  aliases,
  onClose,
  onResolve,
}: MissingModsDialogProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(() => new Set<string>());
  const hasKept = entries.some((entry) => entry.kept);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('order.dialog.missingModsTitle')}</DialogTitle>
          <DialogDescription>{t('order.dialog.missingModsDesc')}</DialogDescription>
        </DialogHeader>
        <Col gap={0} className="max-h-[50vh] overflow-y-auto rounded-slight border border-border">
          {entries.map((mod) => (
            <MissingModRow
              key={mod.id}
              mod={mod}
              aliases={aliases}
              newlyMissing={hasKept && !mod.kept}
              checked={selected.has(mod.id)}
              onToggle={() => toggle(mod.id)}
            />
          ))}
        </Col>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive sm:mr-auto"
            onClick={() => onResolve(new Set(entries.map((entry) => entry.id)))}
          >
            {t('order.removeAllMissingMods', { count: entries.length })}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={selected.size === 0}
            onClick={() => onResolve(selected)}
          >
            {t('order.removeSelectedMissingMods', { count: selected.size })}
          </Button>
          <Button size="sm" onClick={() => onResolve(new Set())}>
            {t('order.keepPlaceholders')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MissingModRow({
  mod: { loadId, active },
  aliases,
  newlyMissing,
  checked,
  onToggle,
}: {
  mod: MissingMod;
  aliases: DisplayAliasDto[];
  newlyMissing: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const name =
    findAlias(aliases, { packageId: loadId })?.displayAlias ?? officialDisplayName(loadId);
  return (
    <Row
      asChild
      className="min-h-8 shrink-0 border-b border-border px-2 py-1 text-xs last:border-b-0 hover:bg-accent focus-within:bg-accent"
    >
      <label>
        <input
          type="checkbox"
          className="shrink-0 accent-primary"
          checked={checked}
          onChange={onToggle}
        />
        <Col asChild gap={0} className="flex-1">
          <span>
            {name ? (
              <span className="truncate font-medium" title={name}>
                {name}
              </span>
            ) : null}
            <span className="truncate font-mono" title={loadId}>
              {loadId}
            </span>
          </span>
        </Col>
        {newlyMissing ? <span className="text-warning">{t('order.newlyMissing')}</span> : null}
        <span className="w-16 text-right text-muted-foreground">
          {t(active ? 'order.activeModListTitle' : 'order.unintroducedTitle')}
        </span>
      </label>
    </Row>
  );
}
