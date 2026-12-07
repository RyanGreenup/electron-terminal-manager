/**
 * The layout of the workspace strip, and the operations on it.
 *
 * Workspaces stack vertically. Each holds columns on a horizontal strip, and
 * each column holds a tree of splits whose leaves are panes or tab groups.
 * Focus is remembered at every level: a workspace keeps its focused column,
 * a column its focused leaf, a leaf its active tab.
 *
 * Every operation here takes a mutable layout and changes it in place, so it
 * runs as is on a store draft (`store.ts`) or on a plain object in a test.
 * Nothing here is reactive and nothing touches the DOM.
 */

type PaneKind = "terminal" | "browser" | "agenda" | "notes" | "empty";

interface Pane {
  id: string;
  kind: PaneKind;
  title: string;
  props?: Record<string, unknown>;
}

/** A leaf shows one pane, or several as tabs. */
interface Leaf {
  id: string;
  tabs: Pane[];
  activeTab: number;
}

/** `row` puts the children side by side, `column` stacks them. */
type SplitDir = "row" | "column";

interface Split {
  id: string;
  dir: SplitDir;
  children: LayoutNode[];
  sizes: number[];
}

type LayoutNode = Leaf | Split;

interface Column {
  id: string;
  /** In px, or `FILL` for the width of the strip. */
  width: number;
  root: LayoutNode;
  focusedLeafId: string;
}

interface Workspace {
  id: string;
  name: string;
  columns: Column[];
  focusedColumn: number;
}

interface Layout {
  workspaces: Workspace[];
  activeWorkspace: number;
}

type PaneDirection = "up" | "down" | "left" | "right";

/** The width of a column that fills the strip. */
const FILL = 0;

/** The widths that `cycleWidth` steps through, in order. */
const WIDTH_PRESETS: readonly number[] = [420, 600, 720, FILL];

const DEFAULT_TITLES: Record<PaneKind, string> = {
  agenda: "Agenda",
  browser: "Web view",
  empty: "Empty slot",
  notes: "Notes",
  terminal: "Terminal",
};

const DEFAULT_WIDTHS: Record<PaneKind, number> = {
  agenda: 420,
  browser: 720,
  empty: 420,
  notes: 420,
  terminal: 600,
};

const newId = (): string => crypto.randomUUID();

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const isLeaf = (node: LayoutNode): node is Leaf => "tabs" in node;

const makePane = (kind: PaneKind, props?: Record<string, unknown>): Pane => ({
  id: newId(),
  kind,
  title: DEFAULT_TITLES[kind],
  ...(props === undefined ? {} : { props }),
});

const makeLeaf = (pane: Pane): Leaf => ({
  activeTab: 0,
  id: newId(),
  tabs: [pane],
});

const makeColumn = (pane: Pane, width = DEFAULT_WIDTHS[pane.kind]): Column => {
  const leaf = makeLeaf(pane);
  return { focusedLeafId: leaf.id, id: newId(), root: leaf, width };
};

const makeWorkspace = (name: string, panes: Pane[] = []): Workspace => ({
  columns: panes.map((pane) => makeColumn(pane)),
  focusedColumn: 0,
  id: newId(),
  name,
});

/** The layout of a first start: one workspace for each kind of work. */
const starterLayout = (): Layout => ({
  activeWorkspace: 0,
  workspaces: [
    makeWorkspace("dev", [makePane("terminal"), makePane("notes")]),
    makeWorkspace("docs", [makePane("browser"), makePane("terminal")]),
    makeWorkspace("comms", [makePane("agenda")]),
  ],
});

/** The leaves of a tree, in reading order. */
const leavesOf = (node: LayoutNode): Leaf[] =>
  isLeaf(node) ? [node] : node.children.flatMap((child) => leavesOf(child));

/** Every pane of a tree, tabs included. */
const panesOf = (node: LayoutNode): Pane[] =>
  leavesOf(node).flatMap((leaf) => leaf.tabs);

/** The chain of nodes from the root down to the node with `id`, or `undefined`. */
const pathTo = (node: LayoutNode, id: string): LayoutNode[] | undefined => {
  if (node.id === id) {
    return [node];
  }
  if (isLeaf(node)) {
    return undefined;
  }
  for (const child of node.children) {
    const path = pathTo(child, id);
    if (path) {
      return [node, ...path];
    }
  }
  return undefined;
};

const activeWorkspaceOf = (layout: Layout): Workspace | undefined =>
  layout.workspaces[layout.activeWorkspace];

const focusedColumnOf = (
  workspace: Workspace | undefined,
): Column | undefined => workspace?.columns[workspace.focusedColumn];

/** The focused leaf of a column. Falls back to its first leaf. */
const focusedLeafOf = (column: Column | undefined): Leaf | undefined => {
  if (!column) {
    return undefined;
  }
  const leaves = leavesOf(column.root);
  return leaves.find((leaf) => leaf.id === column.focusedLeafId) ?? leaves[0];
};

/** The pane that has focus in the whole layout. */
const focusedPaneOf = (layout: Layout): Pane | undefined => {
  const leaf = focusedLeafOf(focusedColumnOf(activeWorkspaceOf(layout)));
  return leaf?.tabs[leaf.activeTab];
};

/** Where a pane is: its workspace, column and leaf, by index and object. */
interface PaneLocation {
  workspace: number;
  column: number;
  leaf: Leaf;
  tab: number;
}

const locatePane = (
  layout: Layout,
  paneId: string,
): PaneLocation | undefined => {
  for (const [w, workspace] of layout.workspaces.entries()) {
    for (const [c, column] of workspace.columns.entries()) {
      for (const leaf of leavesOf(column.root)) {
        const tab = leaf.tabs.findIndex((pane) => pane.id === paneId);
        if (tab !== -1) {
          return { column: c, leaf, tab, workspace: w };
        }
      }
    }
  }
  return undefined;
};

// Commands. Each takes the layout first and changes it in place.

/** Moves the focus to the column `delta` steps away. Stops at the ends. */
const focusColumn = (layout: Layout, delta: number): void => {
  const workspace = activeWorkspaceOf(layout);
  if (!workspace || workspace.columns.length === 0) {
    return;
  }
  workspace.focusedColumn = clamp(
    workspace.focusedColumn + delta,
    0,
    workspace.columns.length - 1,
  );
};

/** Moves to the workspace `delta` steps away. It keeps its own focused column. */
const focusWorkspace = (layout: Layout, delta: number): void => {
  layout.activeWorkspace = clamp(
    layout.activeWorkspace + delta,
    0,
    layout.workspaces.length - 1,
  );
};

/** Shows a workspace, and focuses one of its columns when given. */
const jumpTo = (layout: Layout, workspace: number, column?: number): void => {
  layout.activeWorkspace = clamp(workspace, 0, layout.workspaces.length - 1);
  const target = activeWorkspaceOf(layout);
  if (target && column !== undefined && target.columns.length > 0) {
    target.focusedColumn = clamp(column, 0, target.columns.length - 1);
  }
};

/** The axis of a direction, as the split direction that lays it out. */
const axisOf = (direction: PaneDirection): SplitDir =>
  direction === "up" || direction === "down" ? "column" : "row";

/** The leaf nearest to the side a move comes in from. */
const entryLeaf = (
  node: LayoutNode,
  direction: PaneDirection,
): Leaf | undefined => {
  const leaves = leavesOf(node);
  return direction === "up" || direction === "left" ? leaves.at(-1) : leaves[0];
};

/**
 * Moves the focus to the neighbouring leaf in the focused column. It climbs
 * to the nearest split along the direction's axis that has a sibling on
 * that side, and enters the sibling from the near edge. Stops at the edge
 * of the column.
 *
 * @returns Whether the focus moved.
 */
const focusPane = (layout: Layout, direction: PaneDirection): boolean => {
  const column = focusedColumnOf(activeWorkspaceOf(layout));
  const leaf = focusedLeafOf(column);
  if (!column || !leaf) {
    return false;
  }
  const path = pathTo(column.root, leaf.id) ?? [];
  const step = direction === "up" || direction === "left" ? -1 : 1;
  for (let depth = path.length - 2; depth >= 0; depth -= 1) {
    const parent = path[depth];
    const child = path[depth + 1];
    if (
      parent &&
      child &&
      !isLeaf(parent) &&
      parent.dir === axisOf(direction)
    ) {
      const sibling = parent.children[parent.children.indexOf(child) + step];
      const target = sibling && entryLeaf(sibling, direction);
      if (target) {
        column.focusedLeafId = target.id;
        return true;
      }
    }
  }
  return false;
};

/**
 * Moves to the pane above or below, and past the top or bottom pane of the
 * column to the workspace above or below, like Niri's
 * focus-window-or-workspace-up and -down.
 */
const focusPaneOrWorkspace = (layout: Layout, direction: "up" | "down"): void => {
  if (!focusPane(layout, direction)) {
    focusWorkspace(layout, direction === "up" ? -1 : 1);
  }
};

/** Focuses a leaf, wherever it is, and shows its workspace and column. */
const focusLeaf = (layout: Layout, leafId: string): void => {
  for (const [w, workspace] of layout.workspaces.entries()) {
    for (const [c, column] of workspace.columns.entries()) {
      if (pathTo(column.root, leafId)) {
        layout.activeWorkspace = w;
        workspace.focusedColumn = c;
        column.focusedLeafId = leafId;
        return;
      }
    }
  }
};

/** Opens a pane in a new column right of the focused one, and focuses it. */
const openPane = (
  layout: Layout,
  kind: PaneKind,
  props?: Record<string, unknown>,
): Pane => {
  const pane = makePane(kind, props);
  const workspace = activeWorkspaceOf(layout);
  if (!workspace) {
    return pane;
  }
  const at = workspace.columns.length === 0 ? 0 : workspace.focusedColumn + 1;
  workspace.columns.splice(at, 0, makeColumn(pane));
  workspace.focusedColumn = at;
  return pane;
};

/**
 * Splits the focused leaf and puts a new terminal in the new half, after it.
 * Inside a split of the same direction the new leaf joins that split, so
 * repeated splits make even rows instead of a deep tree.
 */
const splitFocused = (layout: Layout, dir: SplitDir): Pane | undefined => {
  const column = focusedColumnOf(activeWorkspaceOf(layout));
  const leaf = focusedLeafOf(column);
  if (!column || !leaf) {
    return openPane(layout, "terminal");
  }
  const pane = makePane("terminal");
  const fresh = makeLeaf(pane);
  const path = pathTo(column.root, leaf.id) ?? [leaf];
  const parent = path.at(-2);
  if (parent && !isLeaf(parent) && parent.dir === dir) {
    const at = parent.children.findIndex((child) => child.id === leaf.id) + 1;
    parent.children.splice(at, 0, fresh);
    parent.sizes.splice(at, 0, 1);
  } else {
    const split: Split = {
      children: [leaf, fresh],
      dir,
      id: newId(),
      sizes: [1, 1],
    };
    if (parent && !isLeaf(parent)) {
      parent.children[
        parent.children.findIndex((child) => child.id === leaf.id)
      ] = split;
    } else {
      column.root = split;
    }
  }
  column.focusedLeafId = fresh.id;
  return pane;
};

/** Takes a leaf out of its column's tree. A split left with one child is replaced by it. */
const removeLeaf = (column: Column, leafId: string): void => {
  const path = pathTo(column.root, leafId);
  const parent = path?.at(-2);
  if (!path || !parent || isLeaf(parent)) {
    return;
  }
  const at = parent.children.findIndex((child) => child.id === leafId);
  parent.children.splice(at, 1);
  parent.sizes.splice(at, 1);
  const [only] = parent.children;
  if (parent.children.length === 1 && only) {
    const grandparent = path.at(-3);
    if (grandparent && !isLeaf(grandparent)) {
      const slot = grandparent.children.findIndex(
        (child) => child.id === parent.id,
      );
      // A child of the same direction as its new parent merges into it
      if (!isLeaf(only) && only.dir === grandparent.dir) {
        const size = grandparent.sizes[slot] ?? 1;
        grandparent.children.splice(slot, 1, ...only.children);
        grandparent.sizes.splice(
          slot,
          1,
          ...only.sizes.map(() => size / only.children.length),
        );
      } else {
        grandparent.children[slot] = only;
      }
    } else {
      column.root = only;
    }
  }
};

/**
 * Closes one pane. An emptied leaf leaves its split, an emptied column
 * leaves its workspace, and the focus moves to the nearest survivor.
 *
 * @returns The closed pane, so its host can release what it holds.
 */
const closePane = (layout: Layout, paneId: string): Pane | undefined => {
  const at = locatePane(layout, paneId);
  const workspace = at && layout.workspaces[at.workspace];
  const column = workspace?.columns[at?.column ?? -1];
  if (!at || !workspace || !column) {
    return undefined;
  }
  const [closed] = at.leaf.tabs.splice(at.tab, 1);
  if (at.leaf.tabs.length > 0) {
    at.leaf.activeTab = clamp(
      at.leaf.activeTab > at.tab ? at.leaf.activeTab - 1 : at.leaf.activeTab,
      0,
      at.leaf.tabs.length - 1,
    );
    return closed;
  }
  const leaves = leavesOf(column.root);
  if (leaves.length === 1) {
    workspace.columns.splice(at.column, 1);
    if (
      at.column < workspace.focusedColumn ||
      workspace.focusedColumn >= workspace.columns.length
    ) {
      workspace.focusedColumn = Math.max(0, workspace.focusedColumn - 1);
    }
    return closed;
  }
  const index = leaves.findIndex((leaf) => leaf.id === at.leaf.id);
  removeLeaf(column, at.leaf.id);
  if (column.focusedLeafId === at.leaf.id) {
    const rest = leavesOf(column.root);
    column.focusedLeafId = (rest[Math.max(0, index - 1)] ?? rest[0])?.id ?? "";
  }
  return closed;
};

/** Closes the focused pane. */
const closeFocused = (layout: Layout): Pane | undefined => {
  const pane = focusedPaneOf(layout);
  return pane && closePane(layout, pane.id);
};

/**
 * Steps the focused column to the next width preset. A width between
 * presets goes to the next larger one; the last wraps to the first.
 */
const cycleWidth = (layout: Layout): void => {
  const column = focusedColumnOf(activeWorkspaceOf(layout));
  if (!column) {
    return;
  }
  const at = WIDTH_PRESETS.indexOf(column.width);
  const next =
    at === -1
      ? (WIDTH_PRESETS.find((width) => width > column.width) ?? FILL)
      : WIDTH_PRESETS[(at + 1) % WIDTH_PRESETS.length];
  column.width = next ?? FILL;
};

/** Swaps the focused column with its neighbour. Stops at the ends. */
const moveColumn = (layout: Layout, delta: number): void => {
  const workspace = activeWorkspaceOf(layout);
  if (!workspace) {
    return;
  }
  const from = workspace.focusedColumn;
  const to = clamp(from + delta, 0, workspace.columns.length - 1);
  const moving = workspace.columns[from];
  const other = workspace.columns[to];
  if (from === to || !moving || !other) {
    return;
  }
  workspace.columns[from] = other;
  workspace.columns[to] = moving;
  workspace.focusedColumn = to;
};

/** Adds a tab to the focused leaf, or opens a column when there is none. */
const newTab = (
  layout: Layout,
  kind: PaneKind = "terminal",
): Pane | undefined => {
  const leaf = focusedLeafOf(focusedColumnOf(activeWorkspaceOf(layout)));
  if (!leaf) {
    return openPane(layout, kind);
  }
  const pane = makePane(kind);
  leaf.tabs.splice(leaf.activeTab + 1, 0, pane);
  leaf.activeTab += 1;
  return pane;
};

/** Moves to the tab `delta` steps away in the focused leaf. Stops at the ends. */
const focusTab = (layout: Layout, delta: number): void => {
  const leaf = focusedLeafOf(focusedColumnOf(activeWorkspaceOf(layout)));
  if (leaf) {
    leaf.activeTab = clamp(leaf.activeTab + delta, 0, leaf.tabs.length - 1);
  }
};

/** Shows one tab of a leaf and focuses the leaf. */
const selectTab = (layout: Layout, leafId: string, tab: number): void => {
  focusLeaf(layout, leafId);
  const column = focusedColumnOf(activeWorkspaceOf(layout));
  const leaf =
    column && leavesOf(column.root).find((each) => each.id === leafId);
  if (leaf) {
    leaf.activeTab = clamp(tab, 0, leaf.tabs.length - 1);
  }
};

/** Adds a workspace at the bottom and shows it. */
const addWorkspace = (layout: Layout, name?: string): void => {
  layout.workspaces.push(
    makeWorkspace(name ?? `ws ${layout.workspaces.length + 1}`),
  );
  layout.activeWorkspace = layout.workspaces.length - 1;
};

/** Changes a pane in place, such as an empty slot that becomes a terminal. */
const replacePane = (
  layout: Layout,
  paneId: string,
  kind: PaneKind,
  props?: Record<string, unknown>,
): void => {
  const at = locatePane(layout, paneId);
  const pane = at?.leaf.tabs[at.tab];
  if (at && pane) {
    at.leaf.tabs[at.tab] = { ...makePane(kind, props), id: pane.id };
    focusLeaf(layout, at.leaf.id);
  }
};

/** Sets what a pane shows in its title bar, such as the title a shell sets. */
const setPaneTitle = (layout: Layout, paneId: string, title: string): void => {
  const at = locatePane(layout, paneId);
  const pane = at?.leaf.tabs[at.tab];
  if (pane && pane.title !== title) {
    pane.title = title;
  }
};

/** Merges values into a pane's props, such as the directory a shell moved to. */
const setPaneProps = (
  layout: Layout,
  paneId: string,
  patch: Record<string, unknown>,
): void => {
  const at = locatePane(layout, paneId);
  const pane = at?.leaf.tabs[at.tab];
  if (
    pane &&
    Object.entries(patch).some(([key, value]) => pane.props?.[key] !== value)
  ) {
    pane.props = { ...pane.props, ...patch };
  }
};

export {
  DEFAULT_TITLES,
  FILL,
  WIDTH_PRESETS,
  activeWorkspaceOf,
  addWorkspace,
  closeFocused,
  closePane,
  cycleWidth,
  focusColumn,
  focusLeaf,
  focusPane,
  focusPaneOrWorkspace,
  focusTab,
  focusWorkspace,
  focusedColumnOf,
  focusedLeafOf,
  focusedPaneOf,
  isLeaf,
  jumpTo,
  leavesOf,
  locatePane,
  makeColumn,
  makeLeaf,
  makePane,
  makeWorkspace,
  moveColumn,
  newTab,
  openPane,
  panesOf,
  replacePane,
  selectTab,
  setPaneProps,
  setPaneTitle,
  splitFocused,
  starterLayout,
};
export type {
  Column,
  Layout,
  LayoutNode,
  Leaf,
  Pane,
  PaneDirection,
  PaneKind,
  Split,
  SplitDir,
  Workspace,
};
