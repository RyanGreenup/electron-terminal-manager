/**
 * The xterm.js instances of the terminal panes, one per pane, kept outside
 * the component tree.
 *
 * A pane's component mounts and unmounts as the layout changes: a split
 * turns its leaf into a branch, a tab hides it. The instance must survive
 * all of that, so it lives here, in an element of its own that each mount
 * moves into its host. Only `disposeTerminal`, called when the pane closes,
 * ends it and its shell.
 */
import "@xterm/xterm/css/xterm.css";

import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";

import { resolveTheme } from "../components/terminal/theme";
import { ptyHost } from "./pty-host";

interface TerminalHooks {
  /** The directory to start the shell in, such as one saved from the last run. */
  cwd?: string;
  /** Whether a key press is a keymap chord, which the shell must not get. */
  isChord: (event: KeyboardEvent) => boolean;
  /** The shell started, or moved to another directory. */
  onCwd: (cwd: string, home: string) => void;
  /** The shell ended. */
  onExit: (code: number) => void;
  /** The shell set the title of its terminal. */
  onTitle: (title: string) => void;
}

interface Session {
  element: HTMLDivElement;
  fit: FitAddon;
  hooks: TerminalHooks;
  term: Terminal;
  /** The id of the shell, once it runs. */
  ptyId?: string;
  cwd?: string;
  home: string;
  exited: boolean;
  size: { cols: number; rows: number };
  release: (() => void)[];
}

const FONT =
  "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, Menlo, monospace";
/** How often the working directories are asked for, to save them. */
const CWD_POLL_MS = 5000;

const sessions = new Map<string, Session>();
let poll: ReturnType<typeof setInterval> | undefined;

/** Asks each shell where it is, and reports the ones that moved. */
const pollCwds = (): void => {
  const host = ptyHost();
  for (const session of sessions.values()) {
    if (session.ptyId !== undefined && !session.exited) {
      host
        .cwd(session.ptyId)
        .then((cwd) => {
          if (cwd !== undefined && cwd !== session.cwd) {
            session.cwd = cwd;
            session.hooks.onCwd(cwd, session.home);
          }
        })
        .catch(() => {});
    }
  }
};

/** Fits the terminal to its element and tells the shell the new size. */
const fitSession = (session: Session): void => {
  // A hidden element has no size, and fitting it would shrink the terminal to nothing
  if (session.element.clientWidth === 0 || session.element.clientHeight === 0) {
    return;
  }
  session.fit.fit();
  const { cols, rows } = session.term;
  if (
    session.ptyId !== undefined &&
    (cols !== session.size.cols || rows !== session.size.rows)
  ) {
    session.size = { cols, rows };
    ptyHost().resize(session.ptyId, cols, rows);
  }
};

/** Starts the shell of a session and wires it to the terminal. */
const spawnShell = async (session: Session): Promise<void> => {
  const host = ptyHost();
  const { term } = session;
  const spawned = await host.spawn({
    cols: term.cols,
    rows: term.rows,
    ...(session.hooks.cwd === undefined ? {} : { cwd: session.hooks.cwd }),
  });
  // The pane closed while the shell was starting
  if (session.exited) {
    host.kill(spawned.id);
    return;
  }
  session.ptyId = spawned.id;
  session.cwd = spawned.cwd;
  session.home = spawned.home;
  session.size = { cols: term.cols, rows: term.rows };
  session.hooks.onCwd(spawned.cwd, spawned.home);
  const input = term.onData((data) => {
    host.write(spawned.id, data);
  });
  session.release.push(
    host.onData(spawned.id, (data) => {
      term.write(data);
    }),
    host.onExit(spawned.id, (code) => {
      session.exited = true;
      session.hooks.onExit(code);
    }),
    () => {
      input.dispose();
    },
  );
  fitSession(session);
};

const createSession = (
  paneId: string,
  host: HTMLElement,
  hooks: TerminalHooks,
): Session => {
  const element = document.createElement("div");
  element.className = "ws-term-surface";
  host.append(element);
  const term = new Terminal({
    cursorBlink: true,
    fontFamily: FONT,
    fontSize: 13,
    lineHeight: 1.2,
    scrollback: 10_000,
    theme: resolveTheme(host),
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(element);
  // The shell root stops chords before they reach xterm; this covers the
  // events that root listener does not see, such as keypress and keyup
  term.attachCustomKeyEventHandler((event) => !hooks.isChord(event));
  const session: Session = {
    element,
    exited: false,
    fit,
    home: "",
    hooks,
    release: [],
    size: { cols: term.cols, rows: term.rows },
    term,
  };
  sessions.set(paneId, session);
  const title = term.onTitleChange((value) => {
    hooks.onTitle(value);
  });
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      fitSession(session);
    });
  });
  observer.observe(element);
  session.release.push(() => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    title.dispose();
  });
  fitSession(session);
  spawnShell(session).catch((error: unknown) => {
    term.write(`\r\nCould not start a shell: ${String(error)}\r\n`);
  });
  poll ??= setInterval(pollCwds, CWD_POLL_MS);
  return session;
};

/**
 * Puts the terminal of a pane into an element, making it on the first call.
 * A later call moves the same terminal, with its scrollback and shell, into
 * the new element.
 *
 * @param paneId - The pane the terminal belongs to.
 * @param host - The element to show it in. It must be in the document.
 * @param hooks - Used only when the terminal is made.
 */
const attachTerminal = (
  paneId: string,
  host: HTMLElement,
  hooks: TerminalHooks,
): void => {
  const session = sessions.get(paneId);
  if (!session) {
    createSession(paneId, host, hooks);
    return;
  }
  if (session.element.parentElement !== host) {
    host.append(session.element);
  }
  requestAnimationFrame(() => {
    fitSession(session);
  });
};

/** Gives the keyboard to a pane's terminal. Returns false when it has none. */
const focusTerminal = (paneId: string): boolean => {
  const textarea = sessions.get(paneId)?.term.textarea;
  if (!textarea) {
    return false;
  }
  textarea.focus({ preventScroll: true });
  return true;
};

/** Ends a pane's terminal and its shell. */
const disposeTerminal = (paneId: string): void => {
  const session = sessions.get(paneId);
  if (!session) {
    return;
  }
  sessions.delete(paneId);
  for (const release of session.release) {
    release();
  }
  if (session.ptyId !== undefined && !session.exited) {
    ptyHost().kill(session.ptyId);
  }
  session.exited = true;
  session.term.dispose();
  session.element.remove();
  if (sessions.size === 0 && poll !== undefined) {
    clearInterval(poll);
    poll = undefined;
  }
};

export { attachTerminal, disposeTerminal, focusTerminal };
export type { TerminalHooks };
