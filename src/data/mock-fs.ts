/* A pretend file server for the async tree demo.

   Listings are paginated with an opaque cursor, as a real directory API
   would be. The root never ends: every page of it returns another cursor, so
   the client must treat the tree as unbounded. Folders below it hold a
   deterministic mix of subfolders and files, some of them longer than one
   page. Requests take a few hundred milliseconds, honour an AbortSignal, and
   one folder fails on its first request so the retry path can be seen. */

export type EntryKind = 'dir' | 'file';

export interface Entry {
  /** Full path from the root, unique in the tree. */
  readonly value: string;
  readonly name: string;
  readonly kind: EntryKind;
}

export interface Page {
  readonly entries: readonly Entry[];
  /** Pass back to get the next page; null on the last page. */
  readonly cursor: string | null;
}

export const ROOT = '';

const PAGE_SIZE = 40;
const MAX_DEPTH = 3;
const EXTENSIONS = ['ts', 'tsx', 'md', 'json', 'css', 'png'] as const;
const FLAKY_FOLDER = 'project-00003';

const failedOnce = new Set<string>();

/** FNV-1a, so every folder's contents are stable across reloads. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function depthOf(path: string): number {
  return path === ROOT ? 0 : path.split('/').length;
}

function child(path: string, name: string, kind: EntryKind): Entry {
  return { value: path === ROOT ? name : `${path}/${name}`, name, kind };
}

/** The entry at `index` in a folder, or undefined past its end. */
function entryAt(path: string, index: number): Entry | undefined {
  if (path === ROOT) {
    return child(path, `project-${String(index + 1).padStart(5, '0')}`, 'dir');
  }
  const seed = hash(path);
  const dirs = depthOf(path) < MAX_DEPTH ? seed % 5 : 0;
  const files = 6 + ((seed >>> 3) % 110);
  if (index < dirs) {
    return child(path, `module-${index + 1}`, 'dir');
  }
  if (index < dirs + files) {
    const n = index - dirs;
    const ext = EXTENSIONS[(seed + n) % EXTENSIONS.length];
    return child(path, `file-${String(n + 1).padStart(3, '0')}.${ext}`, 'file');
  }
  return undefined;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** One page of a folder's listing, starting at `cursor`. */
export async function listDirectory(
  path: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page> {
  const start = cursor === null ? 0 : Number(cursor);
  await wait(350 + (hash(`${path}:${start}`) % 450), signal);
  if (path === FLAKY_FOLDER && !failedOnce.has(path)) {
    failedOnce.add(path);
    throw new Error(`Couldn't list ${path}`);
  }
  const entries: Entry[] = [];
  for (let i = start; i < start + PAGE_SIZE; i++) {
    const entry = entryAt(path, i);
    if (entry === undefined) {
      break;
    }
    entries.push(entry);
  }
  const next = start + entries.length;
  return { entries, cursor: entryAt(path, next) === undefined ? null : String(next) };
}
