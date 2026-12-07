/* A file tree over a paginated, unbounded server listing.

   - Folders load their first page through the Tree's `loadChildren` the first
     time they open; the indicator turns into a spinner meanwhile, and into a
     retry icon if the request fails.
   - Every listing is paged. When a folder's "loading more" row scrolls into
     range, its next page is fetched, so the root never has to end.
   - Only rows near the viewport mount. `items` still gives the Tree the whole
     loaded shape, so keyboard navigation and ARIA cover unmounted rows.
   - Rows sit at `transform: translateY(var(--y))`, so rows that move
     animate. (Not `translate`: theme.css pins that to none under reduced
     motion.) Rows that appear slide out from under their folder
     (@starting-style), and rows that disappear leave a short-lived
     aria-hidden ghost that folds back into their folder. */
import { createEffect, createMemo, createSignal, flush, For, Match, onSettled, Show, Switch } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Tree, TreeItem, TreeItemIndicator, TreeItemLabel } from '@ui-sdk/solid/tree';
import type { TreeItemData } from '@ui-sdk/solid/tree';
import ChevronRightIcon from '@lucide/solid/icons/chevron-right';
import FileCodeIcon from '@lucide/solid/icons/file-code';
import FileIcon from '@lucide/solid/icons/file';
import FileImageIcon from '@lucide/solid/icons/file-image';
import FileBracesIcon from '@lucide/solid/icons/file-braces';
import FileTextIcon from '@lucide/solid/icons/file-text';
import FolderIcon from '@lucide/solid/icons/folder';
import FolderOpenIcon from '@lucide/solid/icons/folder-open';
import LoaderCircleIcon from '@lucide/solid/icons/loader-circle';
import RotateCwIcon from '@lucide/solid/icons/rotate-cw';
import { listDirectory, ROOT } from '../data/mock-fs';
import type { Entry } from '../data/mock-fs';
import './AsyncVirtualTree.css';

/** Row pitch in pixels: web.css's 30px label plus the tree's 1px gaps. */
const ROW = 32;
/** Matches .vtree-scroller's height. */
const VIEWPORT = 384;
/** The mounted window moves in steps of this many rows, with one step of
    overscan each side, so scrolling remounts rows in batches, not per row. */
const CHUNK = 8;
/** How long a new row counts as new, and how long a ghost lives. */
const MOTION_MS = 400;

/** One folder's loaded pages. Replaced whole when a page arrives, never edited. */
interface Listing {
  readonly entries: readonly Entry[];
  readonly cursor: string | null;
}

/** A folder whose next page is in flight or failed. Kept apart from Listing
    so status changes don't rebuild rows or the Tree's items. */
type PageStatus = 'loading' | 'failed';

interface ItemRow {
  readonly kind: 'item';
  readonly key: string;
  readonly y: number;
  readonly level: number;
  readonly parent: string;
  readonly entry: Entry;
}

interface MoreRow {
  readonly kind: 'more';
  readonly key: string;
  readonly y: number;
  readonly level: number;
  readonly parent: string;
}

type Row = ItemRow | MoreRow;

interface Ghost extends ItemRow {
  readonly toY: number;
}

/** When a row first appeared and where it slides in from. Not reactive. */
interface Birth {
  readonly at: number;
  readonly fromY: number;
  readonly delay: number;
}

/** Equal when both hold the same row objects in the same order. */
function sameRows<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((row, i) => row === b[i]);
}

function FileTypeIcon(props: { readonly name: string }): JSX.Element {
  const ext = () => props.name.slice(props.name.lastIndexOf('.') + 1);
  return (
    <Switch fallback={<FileIcon />}>
      <Match when={['ts', 'tsx', 'css'].includes(ext())}>
        <FileCodeIcon />
      </Match>
      <Match when={ext() === 'json'}>
        <FileBracesIcon />
      </Match>
      <Match when={ext() === 'md'}>
        <FileTextIcon />
      </Match>
      <Match when={ext() === 'png'}>
        <FileImageIcon />
      </Match>
    </Switch>
  );
}

/** A row's look without TreeItem, for ghosts that are leaving. */
function GhostRow(props: { readonly ghost: Ghost }): JSX.Element {
  return (
    <div
      class="vtree-ghost"
      data-branch={props.ghost.entry.kind === 'dir' ? '' : undefined}
      style={{
        '--y': `${props.ghost.y}px`,
        '--to-y': `${props.ghost.toY}px`,
        '--tree-level': String(props.ghost.level),
      }}
    >
      <Show when={props.ghost.entry.kind === 'dir'} fallback={<FileTypeIcon name={props.ghost.entry.name} />}>
        <ChevronRightIcon />
        <FolderIcon />
      </Show>
      <span>{props.ghost.entry.name}</span>
    </div>
  );
}

export default function AsyncVirtualTree(): JSX.Element {
  // One signal holding immutable listings, rather than a store: the memos
  // below walk every entry, and a store would subscribe them to each one.
  const [listings, setListings] = createSignal<ReadonlyMap<string, Listing>>(new Map());
  const listing = (key: string): Listing | undefined => listings().get(key);
  const patch = (key: string, next: (current: Listing | undefined) => Listing): void => {
    setListings((current) => new Map(current).set(key, next(current.get(key))));
  };
  const [expanded, setExpanded] = createSignal<string[]>([]);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [rootFailed, setRootFailed] = createSignal(false);
  const [ghosts, setGhosts] = createSignal<readonly Ghost[]>([]);
  let scroller: HTMLDivElement | undefined;

  const births = new Map<string, Birth>();
  let known = new Set<string>();

  /** The loaded hierarchy, for the Tree's `items`. An unloaded folder is []. */
  const items = createMemo(() => {
    const build = (key: string): TreeItemData[] =>
      (listing(key)?.entries ?? []).map((entry) =>
        entry.kind === 'dir'
          ? { value: entry.value, label: entry.name, children: build(entry.value) }
          : { value: entry.value, label: entry.name },
      );
    return build(ROOT);
  });

  /** Open branches flattened into positioned rows, with a "more" row after each unfinished listing. */
  const rows = createMemo(() => {
    const open = new Set(expanded());
    const out: Row[] = [];
    const yOf = new Map<string, number>();
    const walk = (key: string, level: number): void => {
      const folder = listing(key);
      if (folder === undefined) {
        return;
      }
      for (const entry of folder.entries) {
        const y = out.length * ROW;
        yOf.set(entry.value, y);
        out.push({ kind: 'item', key: entry.value, y, level, parent: key, entry });
        if (entry.kind === 'dir' && open.has(entry.value)) {
          walk(entry.value, level + 1);
        }
      }
      if (folder.cursor !== null) {
        out.push({ kind: 'more', key: `more:${key}`, y: out.length * ROW, level, parent: key });
      }
    };
    walk(ROOT, 1);

    // Note when each row first appears, and from where it should slide in:
    // its folder's row, or just above itself at the top level.
    const now = performance.now();
    const next = new Set<string>();
    let fresh = 0;
    for (const row of out) {
      next.add(row.key);
      if (!known.has(row.key)) {
        const fromY = yOf.get(row.parent) ?? row.y - 12;
        births.set(row.key, { at: now, fromY, delay: Math.min(fresh, 12) * 18 });
        fresh += 1;
      }
    }
    known = next;
    return out;
  });

  const yByKey = createMemo(() => new Map(rows().map((row) => [row.key, row.y])));
  // Memos, so scroll events inside one chunk stop here.
  const start = createMemo(() => Math.max(0, (Math.floor(scrollTop() / ROW / CHUNK) - 1) * CHUNK));
  const end = createMemo(() => (Math.ceil((scrollTop() + VIEWPORT) / ROW / CHUNK) + 1) * CHUNK);
  // Scrolling within a row re-slices the same rows; keep the old array then.
  const windowed = createMemo(() => rows().slice(start(), end()), { equals: sameRows });
  const visibleItems = createMemo(
    () => windowed().filter((row): row is ItemRow => row.kind === 'item'),
    { equals: sameRows },
  );
  const visibleMore = createMemo(
    () => windowed().filter((row): row is MoreRow => row.kind === 'more'),
    { equals: sameRows },
  );

  const birthStyle = (row: Row): JSX.CSSProperties => {
    const birth = births.get(row.key);
    return {
      '--y': `${row.y}px`,
      '--from-y': `${birth?.fromY ?? row.y}px`,
      '--delay': `${birth?.delay ?? 0}ms`,
      '--tree-level': String(row.level),
    };
  };
  const isFresh = (key: string): boolean => {
    const birth = births.get(key);
    return birth !== undefined && performance.now() - birth.at < MOTION_MS;
  };

  async function loadRoot(): Promise<void> {
    setRootFailed(false);
    try {
      const page = await listDirectory(ROOT, null);
      patch(ROOT, () => ({ entries: page.entries, cursor: page.cursor }));
    } catch {
      setRootFailed(true);
    }
  }

  /** A folder's first page, for the Tree's loadChildren. */
  async function loadFolder(value: string, details: { readonly signal: AbortSignal }): Promise<void> {
    const page = await listDirectory(value, null, details.signal);
    patch(value, () => ({ entries: page.entries, cursor: page.cursor }));
    // The tree expands the branch once this resolves; render its rows first.
    flush();
  }

  /** Changes a loaded listing in place of the old one; ignores unknown keys. */
  const revise = (key: string, next: (current: Listing) => Listing): void => {
    setListings((current) => {
      const folder = current.get(key);
      return folder === undefined ? current : new Map(current).set(key, next(folder));
    });
  };

  // Page status twice over: a signal for the UI, and plain sets the pager
  // checks. The pager's compute must not read what its apply step writes.
  const [pageStatus, setPageStatus] = createSignal<ReadonlyMap<string, PageStatus>>(new Map());
  const paging = new Set<string>();
  const stalled = new Set<string>();
  const setStatus = (key: string, status: PageStatus | undefined): void => {
    setPageStatus((current) => {
      const next = new Map(current);
      if (status === undefined) {
        next.delete(key);
      } else {
        next.set(key, status);
      }
      return next;
    });
  };

  /** Fetches the page at `cursor` and appends it to the folder's listing. */
  async function loadMore(key: string, cursor: string): Promise<void> {
    if (paging.has(key)) {
      return;
    }
    paging.add(key);
    stalled.delete(key);
    setStatus(key, 'loading');
    try {
      const page = await listDirectory(key, cursor);
      revise(key, (folder) => ({ entries: [...folder.entries, ...page.entries], cursor: page.cursor }));
      setStatus(key, undefined);
    } catch {
      stalled.add(key);
      setStatus(key, 'failed');
    } finally {
      paging.delete(key);
    }
  }

  onSettled(() => {
    void loadRoot();
  });

  // Fetch the next page of any listing whose "more" row is in range.
  createEffect(
    // Read the listings here, in the tracked compute, and hand the apply
    // step plain values: it must not read reactive state itself.
    () =>
      visibleMore().flatMap((row) => {
        const cursor = listing(row.parent)?.cursor;
        return cursor == null ? [] : [{ key: row.parent, cursor }];
      }),
    (pages) => {
      for (const page of pages) {
        // A failed page waits for its Retry button.
        if (!stalled.has(page.key)) {
          void loadMore(page.key, page.cursor);
        }
      }
    },
  );

  // Rows that were on screen and left the list (a folder closed) become
  // ghosts that fold back into the nearest row still shown above them.
  let lastRows: readonly Row[] = [];
  let lastStart = 0;
  let lastEnd = 0;
  createEffect(
    () => ({ all: rows(), yOf: yByKey(), from: start(), to: end() }),
    (next) => {
      const previous = lastRows.slice(lastStart, lastEnd);
      const previousByKey = new Map(lastRows.map((row) => [row.key, row]));
      const changed = next.all !== lastRows;
      lastRows = next.all;
      lastStart = next.from;
      lastEnd = next.to;
      if (!changed) {
        return;
      }
      const yOf = next.yOf;
      const anchorY = (row: Row): number => {
        let key: string | undefined = row.parent;
        while (key !== undefined && !yOf.has(key)) {
          key = previousByKey.get(key)?.parent;
        }
        return key === undefined ? row.y : (yOf.get(key) ?? row.y);
      };
      const leaving = previous
        .filter((row): row is ItemRow => row.kind === 'item' && !yOf.has(row.key))
        .map((row): Ghost => ({ ...row, toY: anchorY(row) }));
      if (leaving.length === 0) {
        return;
      }
      setGhosts((current) => [...current, ...leaving]);
      setTimeout(() => {
        setGhosts((current) => current.filter((ghost) => !leaving.includes(ghost)));
      }, MOTION_MS);
    },
  );

  const anyPaging = createMemo(() => [...pageStatus().values()].includes('loading'));

  return (
    <div class="vtree-demo">
      <div
        ref={(el) => {
          scroller = el;
        }}
        class="vtree-scroller"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <Show when={listing(ROOT) === undefined && !rootFailed()}>
          <div class="vtree-skeleton" aria-hidden="true">
            <For each={Array.from({ length: 10 }, (_, i) => i)}>
              {(i) => <div class="vtree-skeleton-row" style={{ '--i': String(i) }} />}
            </For>
          </div>
        </Show>
        <Show when={rootFailed()}>
          <div class="vtree-error" role="alert">
            Couldn't load the files.
            <button type="button" data-slot="button" onClick={() => void loadRoot()}>
              Retry
            </button>
          </div>
        </Show>

        <Tree
          aria-label="Server files"
          class="vtree"
          items={items()}
          expanded={expanded()}
          onExpandedChange={(next) => setExpanded(next)}
          loadChildren={loadFolder}
          announcement={(change) =>
            ({
              expanded: 'Expanded',
              collapsed: 'Collapsed',
              loading: `Loading ${change.label}`,
              'load-failed': `${change.label} didn't load. Try again.`,
            })[change.type]
          }
          onHighlight={(value) => {
            const y = yByKey().get(value);
            if (scroller === undefined || y === undefined) {
              return;
            }
            if (y < scroller.scrollTop) {
              scroller.scrollTop = y;
            } else if (y + ROW > scroller.scrollTop + scroller.clientHeight) {
              scroller.scrollTop = y + ROW - scroller.clientHeight;
            }
            setScrollTop(scroller.scrollTop);
          }}
          style={{ height: `${rows().length * ROW}px` }}
        >
          <For each={visibleItems()} keyed={(row) => row.key}>
            {(row) => (
              <TreeItem
                value={row().entry.value}
                branch={row().entry.kind === 'dir'}
                label={row().entry.name}
                class="vtree-row"
                data-fresh={isFresh(row().key) ? '' : undefined}
                style={birthStyle(row())}
              >
                <TreeItemLabel>
                  <Show when={row().entry.kind === 'dir'} fallback={<FileTypeIcon name={row().entry.name} />}>
                    <TreeItemIndicator>
                      <ChevronRightIcon data-name="chevron" />
                      <LoaderCircleIcon data-name="spinner" />
                      <RotateCwIcon data-name="retry" />
                    </TreeItemIndicator>
                    <span data-name="tree-folder-icon">
                      <FolderIcon data-name="closed" />
                      <FolderOpenIcon data-name="open" />
                    </span>
                  </Show>
                  <span>{row().entry.name}</span>
                </TreeItemLabel>
              </TreeItem>
            )}
          </For>
        </Tree>

        {/* Outside the tree, so its ARIA only ever holds tree items. */}
        <div class="vtree-layer">
          <For each={ghosts()}>{(ghost) => <GhostRow ghost={ghost} />}</For>
          <For each={visibleMore()} keyed={(row) => row.key}>
            {(row) => (
              <div
                class="vtree-more"
                data-fresh={isFresh(row().key) ? '' : undefined}
                data-failed={pageStatus().get(row().parent) === 'failed' ? '' : undefined}
                style={birthStyle(row())}
              >
                <Show
                  when={pageStatus().get(row().parent) === 'failed'}
                  fallback={
                    <>
                      <LoaderCircleIcon class="vtree-spin" aria-hidden="true" />
                      <span aria-hidden="true">Loading more...</span>
                    </>
                  }
                >
                  <button type="button" data-slot="button" onClick={() => {
                      const cursor = listing(row().parent)?.cursor;
                      if (cursor != null) {
                        void loadMore(row().parent, cursor);
                      }
                    }}>
                    <RotateCwIcon /> Retry
                  </button>
                </Show>
              </div>
            )}
          </For>
        </div>
      </div>

      <p class="vtree-status" role="status">
        {rows().length.toLocaleString()} rows loaded, {visibleItems().length} in the page
        {anyPaging() ? '. Loading more...' : ''}
      </p>
    </div>
  );
}
