/**
 * The workspace strip: the shell around the strips, and the bars that read
 * and drive the layout. It owns the store, the key listener and the focus.
 */
import type { Component } from "solid-js";

import { Button } from "@ui-sdk/solid/button";
import { For, createEffect, createMemo, onSettled, useContext } from "solid-js";

import type { Layout, PaneKind, Workspace } from "./layout";

import { WorkspaceContext } from "./context";
import { createKeymap } from "./keymap";
import {
  FILL,
  activeWorkspaceOf,
  focusedPaneOf,
  starterLayout,
} from "./layout";
import { paneRegistry } from "./panes";
import { createSaver, loadLayout } from "./persistence";
import { Strip } from "./strip";
import { createWorkspace } from "./store";
import "./workspace.css";

const DOT = String.fromCodePoint(0xb7);

/** The desktop app on a Mac, whose window has its traffic lights in the top bar. */
const MAC_APP =
  /Mac/u.test(globalThis.navigator?.platform ?? "") &&
  /Electron/u.test(globalThis.navigator?.userAgent ?? "");

const Chevron: Component<{ path: string }> = (props) => (
  <svg
    aria-hidden="true"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d={props.path} />
  </svg>
);

/** One segment per column, as wide as the column, the focused one in the accent. */
const StripMinimap: Component = () => {
  const { commands, layout } = useContext(WorkspaceContext);
  const workspace = (): Workspace | undefined => activeWorkspaceOf(layout);
  return (
    <div class="ws-minimap" role="group" aria-label="Columns in this workspace">
      <For each={workspace()?.columns ?? []}>
        {(column, index) => (
          <button
            type="button"
            class="ws-minimap-segment"
            aria-label={`Column ${String(index() + 1)}`}
            aria-current={
              index() === workspace()?.focusedColumn ? "true" : undefined
            }
            style={{
              width: `${String(column.width === FILL ? 48 : Math.round(column.width / 20))}px`,
            }}
            onClick={() => {
              commands.jumpTo(layout.activeWorkspace, index());
            }}
          />
        )}
      </For>
    </div>
  );
};

/** Round buttons for the four focus moves, disabled where the move stops. */
const NavArrows: Component = () => {
  const { commands, layout } = useContext(WorkspaceContext);
  const workspace = (): Workspace | undefined => activeWorkspaceOf(layout);
  return (
    <div class="ws-arrows" role="group" aria-label="Move focus">
      <Button
        class="ws-round"
        aria-label="Previous column"
        disabled={(workspace()?.focusedColumn ?? 0) <= 0}
        onClick={() => commands.focusColumn(-1)}
      >
        <Chevron path="M15 6l-6 6 6 6" />
      </Button>
      <Button
        class="ws-round"
        aria-label="Workspace above"
        disabled={layout.activeWorkspace <= 0}
        onClick={() => commands.focusWorkspace(-1)}
      >
        <Chevron path="M6 15l6-6 6 6" />
      </Button>
      <Button
        class="ws-round"
        aria-label="Workspace below"
        disabled={layout.activeWorkspace >= layout.workspaces.length - 1}
        onClick={() => commands.focusWorkspace(1)}
      >
        <Chevron path="M6 9l6 6 6-6" />
      </Button>
      <Button
        class="ws-round"
        aria-label="Next column"
        disabled={
          (workspace()?.focusedColumn ?? 0) >=
          (workspace()?.columns.length ?? 0) - 1
        }
        onClick={() => commands.focusColumn(1)}
      >
        <Chevron path="M9 6l6 6-6 6" />
      </Button>
    </div>
  );
};

const TopBar: Component = () => {
  const { commands, layout } = useContext(WorkspaceContext);
  const workspace = (): Workspace | undefined => activeWorkspaceOf(layout);
  return (
    <header class="ws-topbar">
      <h1 class="ws-title">{workspace()?.name}</h1>
      <span class="ws-muted">
        workspace {layout.activeWorkspace + 1} {DOT}{" "}
        {workspace()?.columns.length ?? 0} columns
      </span>
      <StripMinimap />
      <NavArrows />
      <Button class="ws-palette" onClick={() => commands.palette()}>
        Jump to pane, tab or task <span class="ws-kbd">soon</span>
      </Button>
    </header>
  );
};

/** Numbered workspace buttons, the active one filled, and one to add a workspace. */
const WorkspaceRail: Component = () => {
  const { commands, layout } = useContext(WorkspaceContext);
  return (
    <nav class="ws-rail" aria-label="Workspaces">
      <For each={layout.workspaces}>
        {(workspace, index) => (
          <Button
            class="ws-rail-button"
            aria-label={`Workspace ${String(index() + 1)}: ${workspace.name}`}
            aria-current={
              index() === layout.activeWorkspace ? "true" : undefined
            }
            onClick={() => commands.jumpTo(index())}
          >
            {index() + 1}
          </Button>
        )}
      </For>
      <Button
        class="ws-rail-button ws-rail-add"
        aria-label="New workspace"
        onClick={() => commands.addWorkspace()}
      >
        +
      </Button>
    </nav>
  );
};

/**
 * The vertical carousel. Every workspace stays mounted, so its terminals
 * keep running; the ones out of view are inert, so Tab cannot reach them.
 */
const WorkspaceViewport: Component = () => {
  const { layout } = useContext(WorkspaceContext);
  return (
    <main class="ws-viewport">
      <div
        class="ws-track"
        style={{
          transform: `translateY(-${String(layout.activeWorkspace * 100)}%)`,
        }}
      >
        <For each={layout.workspaces}>
          {(workspace, index) => (
            <div
              class="ws-workspace"
              inert={index() !== layout.activeWorkspace}
              aria-hidden={
                index() !== layout.activeWorkspace ? "true" : undefined
              }
            >
              <Strip
                workspace={workspace}
                index={index()}
                active={index() === layout.activeWorkspace}
              />
            </div>
          )}
        </For>
      </div>
    </main>
  );
};

/** Key hints, from the keymap, and where the focus is. */
const KeyBar: Component = () => {
  const { keymap, layout } = useContext(WorkspaceContext);
  const hints = createMemo(() => {
    const groups = new Map<string, string[]>();
    for (const binding of keymap.bindings) {
      if (binding.hint !== undefined) {
        groups.set(binding.hint, [
          ...(groups.get(binding.hint) ?? []),
          keymap.label(binding.chord),
        ]);
      }
    }
    return [...groups];
  });
  const workspace = (): Workspace | undefined => activeWorkspaceOf(layout);
  return (
    <footer class="ws-keybar">
      <For each={hints()}>
        {([hint, chords]) => (
          <span class="ws-hint">
            <For each={chords}>
              {(chord) => <kbd class="ws-kbd">{chord}</kbd>}
            </For>{" "}
            {hint}
          </span>
        )}
      </For>
      <span class="ws-readout">
        col{" "}
        {Math.min(
          (workspace()?.focusedColumn ?? 0) + 1,
          workspace()?.columns.length ?? 0,
        )}{" "}
        / {workspace()?.columns.length ?? 0} {DOT} workspace{" "}
        {layout.activeWorkspace + 1} / {layout.workspaces.length}
      </span>
    </footer>
  );
};

/** Gives the keyboard to the focused pane, unless it already has it. */
const focusPaneElement = (
  pane: { id: string; kind: PaneKind } | undefined,
  root: HTMLElement,
): void => {
  if (!pane) {
    root.focus({ preventScroll: true });
    return;
  }
  const body = root.querySelector<HTMLElement>(`[data-pane-id="${pane.id}"]`);
  if (body?.contains(document.activeElement)) {
    return;
  }
  if (!paneRegistry[pane.kind].focus?.(pane.id)) {
    body?.focus({ preventScroll: true });
  }
};

const WorkspaceShell: Component<{ initial?: Layout }> = (props) => {
  // The saver reads the store through `snapshot`, which exists once the store does
  const saver = createSaver(() => store.snapshot());
  const store = createWorkspace(
    props.initial ?? loadLayout() ?? starterLayout(),
    {
      onChange: () => saver.schedule(),
      onClose: (pane) => paneRegistry[pane.kind].dispose?.(pane.id),
    },
  );
  const keymap = createKeymap();
  let root!: HTMLDivElement;

  // DOM focus follows the model: a new focused pane gets the keyboard
  // The memo compares as a string, so only a move of the focus re-runs it
  const focusKey = createMemo(() => {
    const pane = focusedPaneOf(store.layout);
    return pane ? `${pane.kind} ${pane.id}` : "";
  });
  let focused: { id: string; kind: PaneKind } | undefined;
  createEffect(
    () => focusKey(),
    (key) => {
      const [kind, id] = key.split(" ");
      focused = kind && id ? { id, kind: kind as PaneKind } : undefined;
      focusPaneElement(focused, root);
    },
  );

  onSettled(() => {
    // Capture phase, on the window: a chord is taken before any pane sees
    // it, wherever the focus is, even on the body after a pane closed
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing) {
        return;
      }
      const binding = keymap.match(event);
      if (binding) {
        event.preventDefault();
        event.stopPropagation();
        keymap.run(binding, store.commands);
      }
    };
    globalThis.addEventListener("keydown", onKeyDown, { capture: true });
    // A terminal makes its input once it mounts, after the first focus
    requestAnimationFrame(() => {
      focusPaneElement(focused, root);
    });
    return () => {
      globalThis.removeEventListener("keydown", onKeyDown, { capture: true });
      saver.stop();
    };
  });

  return (
    <WorkspaceContext
      value={{ commands: store.commands, keymap, layout: store.layout }}
    >
      <div
        class="ws-shell"
        ref={root}
        tabindex="-1"
        data-mac-app={MAC_APP ? "" : undefined}
      >
        <TopBar />
        <div class="ws-body">
          <WorkspaceRail />
          <WorkspaceViewport />
        </div>
        <KeyBar />
      </div>
    </WorkspaceContext>
  );
};

export { WorkspaceShell };
