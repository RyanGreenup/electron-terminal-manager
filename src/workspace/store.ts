/**
 * The layout store and its commands. Keys, buttons, the rail and the
 * minimap all call these commands; nothing else writes the layout.
 */
import { createStore, snapshot } from "solid-js";

import type { Layout, Pane, PaneDirection, PaneKind, SplitDir } from "./layout";

import * as ops from "./layout";

interface WorkspaceOptions {
  /** Runs for each pane that a command closed, to release what it holds. */
  onClose?: (pane: Pane) => void;
  /** Runs after each command, such as to schedule a save. */
  onChange?: () => void;
}

/** The commands, by the name a keymap entry gives. */
interface Commands {
  addWorkspace: (name?: string) => void;
  closeFocused: () => void;
  closePane: (paneId: string) => void;
  cycleWidth: () => void;
  focusColumn: (delta: number) => void;
  focusLeaf: (leafId: string) => void;
  focusPane: (direction: PaneDirection) => void;
  focusPaneOrWorkspace: (direction: "up" | "down") => void;
  focusTab: (delta: number) => void;
  focusWorkspace: (delta: number) => void;
  jumpTo: (workspace: number, column?: number) => void;
  moveColumn: (delta: number) => void;
  newTab: (kind?: PaneKind) => void;
  openPane: (kind: PaneKind, props?: Record<string, unknown>) => void;
  /** A command that is not built yet, such as the palette. */
  palette: () => void;
  replacePane: (
    paneId: string,
    kind: PaneKind,
    props?: Record<string, unknown>,
  ) => void;
  selectTab: (leafId: string, tab: number) => void;
  setPaneProps: (paneId: string, patch: Record<string, unknown>) => void;
  setPaneTitle: (paneId: string, title: string) => void;
  splitFocused: (dir: SplitDir) => void;
}

type CommandName = keyof Commands;

interface WorkspaceStore {
  commands: Commands;
  layout: Layout;
  /** A plain copy of the layout, for saving. */
  snapshot: () => Layout;
}

/**
 * Makes the store around a layout.
 *
 * @param initial - The layout to start from, such as a restored one.
 * @param options - Hooks for what the commands do outside the layout.
 * @returns The store, read-only, and the commands that change it.
 */
const createWorkspace = (
  initial: Layout = ops.starterLayout(),
  options: WorkspaceOptions = {},
): WorkspaceStore => {
  const [layout, setLayout] = createStore<Layout>(initial);

  /** Runs one operation on the draft. */
  const run = (operation: (draft: Layout) => void): void => {
    setLayout((draft) => {
      operation(draft);
    });
    options.onChange?.();
  };

  /** Runs an operation that closes a pane, then lets the host release it. */
  const close = (operation: (draft: Layout) => Pane | undefined): void => {
    let closed: Pane | undefined;
    run((draft) => {
      closed = operation(draft);
      // The draft is a proxy that ends with the setter: keep a plain copy
      closed &&= { ...closed };
    });
    if (closed) {
      options.onClose?.(closed);
    }
  };

  const commands: Commands = {
    addWorkspace: (name) => run((draft) => ops.addWorkspace(draft, name)),
    closeFocused: () => close((draft) => ops.closeFocused(draft)),
    closePane: (paneId) => close((draft) => ops.closePane(draft, paneId)),
    cycleWidth: () => run((draft) => ops.cycleWidth(draft)),
    focusColumn: (delta) => run((draft) => ops.focusColumn(draft, delta)),
    focusLeaf: (leafId) => run((draft) => ops.focusLeaf(draft, leafId)),
    focusPane: (direction) =>
      run((draft) => {
        ops.focusPane(draft, direction);
      }),
    focusPaneOrWorkspace: (direction) => run((draft) => ops.focusPaneOrWorkspace(draft, direction)),
    focusTab: (delta) => run((draft) => ops.focusTab(draft, delta)),
    focusWorkspace: (delta) => run((draft) => ops.focusWorkspace(draft, delta)),
    jumpTo: (workspace, column) =>
      run((draft) => ops.jumpTo(draft, workspace, column)),
    moveColumn: (delta) => run((draft) => ops.moveColumn(draft, delta)),
    newTab: (kind) => run((draft) => ops.newTab(draft, kind)),
    openPane: (kind, props) => run((draft) => ops.openPane(draft, kind, props)),
    palette: () => {},
    replacePane: (paneId, kind, props) =>
      run((draft) => ops.replacePane(draft, paneId, kind, props)),
    selectTab: (leafId, tab) =>
      run((draft) => ops.selectTab(draft, leafId, tab)),
    setPaneProps: (paneId, patch) =>
      run((draft) => ops.setPaneProps(draft, paneId, patch)),
    setPaneTitle: (paneId, title) =>
      run((draft) => ops.setPaneTitle(draft, paneId, title)),
    splitFocused: (dir) => run((draft) => ops.splitFocused(draft, dir)),
  };

  return { commands, layout, snapshot: () => snapshot(layout) };
};

export { createWorkspace };
export type { CommandName, Commands, WorkspaceOptions, WorkspaceStore };
