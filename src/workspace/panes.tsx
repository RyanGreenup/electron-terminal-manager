/**
 * The pane kinds. The layout code knows a pane only by its kind; this
 * registry says how each kind looks. The real web view replaces one entry.
 */
import type { Component } from "solid-js";

import { Button } from "@ui-sdk/solid/button";
import { For, Show, createEffect, onSettled, useContext } from "solid-js";

import type { Pane, PaneKind } from "./layout";

import { WorkspaceContext } from "./context";
import { DEFAULT_TITLES } from "./layout";
import { ptyHost } from "./pty-host";
import {
  attachTerminal,
  disposeTerminal,
  focusTerminal,
} from "./terminal-sessions";

interface PaneProps {
  pane: Pane;
  focused: boolean;
}

interface PaneDef {
  title: string;
  component: Component<PaneProps>;
  /** Gives the pane's own input the keyboard. Returns false to focus the frame instead. */
  focus?: (paneId: string) => boolean;
  /** Releases what the pane holds once it closes. */
  dispose?: (paneId: string) => void;
  /** The text at the right of the title bar. */
  meta?: (pane: Pane) => string;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** A path with the home directory shown as a tilde. */
const tildify = (path: string, home: string | undefined): string =>
  home && (path === home || path.startsWith(`${home}/`))
    ? `~${path.slice(home.length)}`
    : path;

const TerminalPane: Component<PaneProps> = (props) => {
  const { commands, keymap } = useContext(WorkspaceContext);
  let host!: HTMLDivElement;
  onSettled(() => {
    const paneId = props.pane.id;
    const cwd = text(props.pane.props?.["cwd"]);
    attachTerminal(paneId, host, {
      ...(cwd === undefined ? {} : { cwd }),
      isChord: (event) => keymap.match(event) !== undefined,
      onCwd: (next, home) => {
        commands.setPaneProps(paneId, { cwd: next, home });
      },
      onExit: () => {
        commands.closePane(paneId);
      },
      onTitle: (title) => {
        commands.setPaneTitle(paneId, title);
      },
    });
  });
  // The terminal is made after the shell's first focus pass, so it takes
  // the keyboard itself when its pane has the focus
  createEffect(
    () => (props.focused ? props.pane.id : ""),
    (paneId) => {
      if (paneId !== "") {
        requestAnimationFrame(() => {
          focusTerminal(paneId);
        });
      }
    },
  );
  return <div class="ws-term" ref={host} />;
};

const BrowserCard: Component<PaneProps> = (props) => {
  const { commands } = useContext(WorkspaceContext);
  const url = (): string | undefined => text(props.pane.props?.["url"]);
  return (
    <div class="ws-card ws-card-center">
      <h2 class="ws-card-title">Web view</h2>
      <p class="ws-muted">Coming in a later slice</p>
      <form
        class="ws-address"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("url");
          if (typeof value === "string" && value.trim() !== "") {
            const trimmed = value.trim();
            commands.setPaneProps(props.pane.id, {
              url: /^[a-z]+:\/\//iu.test(trimmed)
                ? trimmed
                : `https://${trimmed}`,
            });
          }
        }}
      >
        <label class="ws-visually-hidden" for={`url-${props.pane.id}`}>
          Address
        </label>
        <input
          id={`url-${props.pane.id}`}
          name="url"
          placeholder="Address, then Enter"
          value={url() ?? ""}
          autocomplete="off"
        />
      </form>
      <Show when={url()}>
        {(value) => <code class="ws-url">{value()}</code>}
      </Show>
      <Button
        class="ws-button"
        disabled={url() === undefined}
        onClick={() => {
          const value = url();
          if (value !== undefined) {
            ptyHost().openExternal(value);
          }
        }}
      >
        Open in system browser
      </Button>
    </div>
  );
};

const AGENDA: readonly {
  tag: string;
  text: string;
  detail: string;
  done?: boolean;
}[] = [
  {
    detail: "ENG-412 - due today",
    tag: "NEXT",
    text: "Fix revoke: expire the sid cookie",
  },
  {
    detail: "ENG-398 - from Priya",
    tag: "TODO",
    text: "Review refresh grace-window PR",
  },
  {
    detail: "IT-77 - asked Fri",
    tag: "WAIT",
    text: "Staging access for new laptop",
  },
  { detail: "closed 09:15", done: true, tag: "DONE", text: "Stand-up notes" },
];

const AgendaCard: Component<PaneProps> = () => (
  <div class="ws-card">
    <div class="ws-card-head">
      <h2 class="ws-card-title">Agenda</h2>
      <span class="ws-badge">placeholder</span>
    </div>
    <p class="ws-section-label">* Today</p>
    <For each={AGENDA}>
      {(item) => (
        <div class={["ws-row", { "ws-done": item.done === true }]}>
          <span class={["ws-badge", `ws-tag-${item.tag.toLowerCase()}`]}>
            {item.tag}
          </span>
          <span>
            {item.text}
            <br />
            <span class="ws-muted ws-small">{item.detail}</span>
          </span>
        </div>
      )}
    </For>
  </div>
);

const NotesCard: Component<PaneProps> = () => (
  <div class="ws-card ws-notes">
    <p class="ws-strong">scratch.md</p>
    <p class="ws-muted">
      Notes land here in a later slice. This card is a placeholder.
    </p>
    <p class="ws-muted">
      - write things down
      <br />- link them to tasks
    </p>
  </div>
);

const EmptySlot: Component<PaneProps> = (props) => {
  const { commands } = useContext(WorkspaceContext);
  return (
    <EmptySlotBody
      onTerminal={() => {
        commands.replacePane(props.pane.id, "terminal");
      }}
      onWebView={() => {
        commands.replacePane(props.pane.id, "browser");
      }}
    />
  );
};

/** The dashed slot, also shown by a workspace with no columns. */
const EmptySlotBody: Component<{
  onTerminal: () => void;
  onWebView: () => void;
}> = (props) => (
  <div class="ws-empty">
    <span class="ws-strong">Empty slot</span>
    <span class="ws-muted ws-small">Open something here</span>
    <div class="ws-empty-actions">
      <Button class="ws-button" onClick={() => props.onTerminal()}>
        New terminal
      </Button>
      <Button class="ws-button" onClick={() => props.onWebView()}>
        New web view
      </Button>
    </div>
  </div>
);

const paneRegistry: Record<PaneKind, PaneDef> = {
  agenda: {
    component: AgendaCard,
    meta: () => "today",
    title: DEFAULT_TITLES.agenda,
  },
  browser: {
    component: BrowserCard,
    meta: (pane) =>
      text(pane.props?.["url"])?.replace(/^https?:\/\//u, "") ?? "coming soon",
    title: DEFAULT_TITLES.browser,
  },
  empty: { component: EmptySlot, title: DEFAULT_TITLES.empty },
  notes: {
    component: NotesCard,
    meta: () => "notes",
    title: DEFAULT_TITLES.notes,
  },
  terminal: {
    component: TerminalPane,
    dispose: disposeTerminal,
    focus: focusTerminal,
    meta: (pane) => {
      const cwd = text(pane.props?.["cwd"]);
      return cwd === undefined ? "" : tildify(cwd, text(pane.props?.["home"]));
    },
    title: DEFAULT_TITLES.terminal,
  },
};

export { EmptySlotBody, paneRegistry };
export type { PaneDef, PaneProps };
