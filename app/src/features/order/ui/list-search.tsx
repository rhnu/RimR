import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronUp, Crosshair, Funnel, Highlighter } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Row } from '@/components/ui/layout';
import type { SearchMode, SearchRowState } from '../model/list-search';

type SearchableRow = {
  id: string;
  search: SearchRowState;
};

type MatchNavigation = {
  index: number;
  count: number;
  move: (direction: -1 | 1) => void;
};

export type RowSearchProps = {
  searchState?: 'current' | 'dimmed';
  searchPosition?: number;
};

/** Keeps the search cursor independent of the selection used for list editing. */
export function useListSearch(rows: readonly SearchableRow[], value: string, mode: SearchMode) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<{ query: string; id: string }>();
  const query = value.trim();
  const highlighting = mode === 'highlight' && query.length > 0;
  const filtering = mode === 'filter' && query.length > 0;
  const matches = useMemo(
    () => (highlighting ? rows.filter((row) => row.search.matched) : []),
    [highlighting, rows],
  );
  const index = cursor?.query === query ? matches.findIndex((row) => row.id === cursor.id) : -1;
  const currentIndex = Math.max(index, 0);
  const current = matches[currentIndex];

  const currentId = current?.id;
  const currentPosition = current?.search.position;
  useLayoutEffect(() => {
    if (currentId !== undefined) revealCurrentRow(contentRef.current);
  }, [query, currentId, currentPosition]);

  const navigation: MatchNavigation | undefined = highlighting
    ? {
        index: current ? currentIndex + 1 : 0,
        count: matches.length,
        move(direction) {
          if (!current) return;

          const target = matches[(currentIndex + direction + matches.length) % matches.length];
          setCursor({ query, id: target.id });
          if (target.id === current.id) revealCurrentRow(contentRef.current);
        },
      }
    : undefined;

  return {
    contentRef,
    filtering,
    navigation,
    resetCursor: () => setCursor(undefined),
    rowSearchProps(row: SearchableRow): RowSearchProps {
      if (filtering) return { searchPosition: row.search.position };
      if (highlighting && row.id === currentId) return { searchState: 'current' };
      if (highlighting && !row.search.matched) return { searchState: 'dimmed' };
      return {};
    },
  };
}

function revealCurrentRow(content: HTMLDivElement | null) {
  const row = content?.querySelector('[data-search-current]');
  if (!content || !row) return;

  const { top, bottom } = row.getBoundingClientRect();
  const viewportTop = content.getBoundingClientRect().top + content.clientTop;
  const viewportBottom = viewportTop + content.clientHeight;
  if (top < viewportTop) content.scrollTop += top - viewportTop;
  else if (bottom > viewportBottom) content.scrollTop += bottom - viewportBottom;
}

export function ListSearchControls({
  mode,
  onModeChange,
  navigation,
}: {
  mode: SearchMode;
  onModeChange: (mode: SearchMode) => void;
  navigation: MatchNavigation | undefined;
}) {
  const { t } = useTranslation();

  return (
    <Tooltip.Provider delayDuration={300}>
      <Row gap={1} className="ml-auto shrink-0">
        {navigation && (
          <Row gap={0}>
            <SearchIconButton
              label={t('order.searchPrevious')}
              shortcut="Shift+Enter"
              icon={ChevronUp}
              disabled={!navigation.count}
              onClick={() => navigation.move(-1)}
            />
            <output className="px-1 text-xs tabular-nums text-muted-foreground">
              <span aria-hidden>
                {navigation.index}/{navigation.count}
              </span>
              <span className="sr-only">
                {t('order.searchPosition', { current: navigation.index, total: navigation.count })}
              </span>
            </output>
            <SearchIconButton
              label={t('order.searchNext')}
              shortcut="Enter"
              icon={ChevronDown}
              disabled={!navigation.count}
              onClick={() => navigation.move(1)}
            />
          </Row>
        )}
        <Row gap={0}>
          <SearchIconButton
            label={t('order.searchModeFilter')}
            icon={Funnel}
            pressed={mode === 'filter'}
            onClick={() => mode !== 'filter' && onModeChange('filter')}
          />
          <SearchIconButton
            label={t('order.searchModeHighlight')}
            icon={Highlighter}
            pressed={mode === 'highlight'}
            onClick={() => mode !== 'highlight' && onModeChange('highlight')}
          />
        </Row>
      </Row>
    </Tooltip.Provider>
  );
}

export function ListSearchInput({
  label,
  value,
  onValueChange,
  navigation,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  navigation: MatchNavigation | undefined;
}) {
  const composing = useRef(false);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (
      event.key !== 'Enter' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      composing.current ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      !navigation?.count
    ) {
      return;
    }

    event.preventDefault();
    navigation.move(event.shiftKey ? -1 : 1);
  }

  return (
    <Input
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      onCompositionStart={() => (composing.current = true)}
      onCompositionEnd={() => (composing.current = false)}
      onKeyDown={handleKeyDown}
      placeholder={label}
      aria-label={label}
      className="h-7 w-2/3 min-w-20 max-w-[22rem] px-2 text-xs shadow-none"
    />
  );
}

function SearchIconButton({
  label,
  icon: Icon,
  shortcut,
  disabled,
  pressed,
  onClick,
}: {
  label: string;
  icon: typeof ChevronUp;
  shortcut?: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 text-muted-foreground aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          aria-label={label}
          aria-disabled={disabled}
          aria-pressed={pressed}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => !disabled && onClick()}
        >
          <Icon aria-hidden />
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="bottom"
          sideOffset={4}
          className="z-50 border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
        >
          {label}
          {shortcut && <kbd className="ml-2 text-muted-foreground">{shortcut}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function ListSearchRowIndicator({ searchState, searchPosition }: RowSearchProps) {
  if (searchState === 'current') {
    return <Crosshair aria-hidden className="size-3.5 shrink-0 text-foreground" />;
  }
  if (searchPosition !== undefined) {
    return (
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{searchPosition}</span>
    );
  }
  return null;
}

export function ListSearchRowName({
  state,
  children,
}: {
  state: RowSearchProps['searchState'];
  children: string;
}) {
  return state === 'dimmed' ? <span className="opacity-65">{children}</span> : children;
}
