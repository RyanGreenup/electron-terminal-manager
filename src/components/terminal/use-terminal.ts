/**
 * The controller of a terminal: one xterm.js instance that follows props.
 *
 * The call site owns the state it would want to change. Options, the theme,
 * the size and the addons are props, and each one has its own effect, so a
 * change to one does not disturb the others. Output is a stream, not a
 * value, so it goes through commands (`write`, `clear`). What the terminal
 * reports comes back through `on*` callbacks and through one signal for each
 * field of state.
 */
import type { ITerminalAddon, Terminal as XTerm } from "@xterm/xterm";
import type { Accessor } from "solid-js";

import { createEffect, createSignal } from "solid-js";

import type { TerminalSetters, TerminalState } from "./terminal-session";
import type {
  TerminalApi,
  TerminalHandlers,
  TerminalOptions,
  UseTerminalProps,
} from "./terminal-types";

import {
  applyOptions,
  applyTheme,
  createState,
  fitSession,
  openSession,
} from "./terminal-session";
import { TERMINAL_HANDLER_PROPS } from "./terminal-types";

/** What each effect of the controller works with. */
interface Scope {
  /** Counts the changes of the colours of the page. */
  colors: Accessor<number>;
  /** The mounted instance. Every effect reads it, so it runs on a mount. */
  mounted: Accessor<XTerm | undefined>;
  read: () => UseTerminalProps;
  state: TerminalState;
}

const EMPTY_OPTIONS: TerminalOptions = {};
const EMPTY_ADDONS: readonly ITerminalAddon[] = [];

/**
 * Keeps the callback props where the listeners of xterm.js can read them.
 * Those listeners run outside any tracking scope, so they cannot read props.
 */
const followHandlers = ({ read, state }: Scope): void => {
  createEffect(
    (): TerminalHandlers => {
      const current = read();
      const next: TerminalHandlers = {};
      for (const name of TERMINAL_HANDLER_PROPS) {
        // Each name maps to the handler of the same name, which a loop
        // over a union of keys cannot show to the type checker
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        (next as Record<string, unknown>)[name] = current[name];
      }
      return next;
    },
    (next) => {
      state.handlers = next;
    },
  );
};

/** Applies each option that changed. */
const followOptions = ({ mounted, read, state }: Scope): void => {
  createEffect(
    () => ({ options: read().options ?? EMPTY_OPTIONS, xterm: mounted() }),
    ({ options, xterm }) => {
      if (xterm && options !== state.appliedOptions) {
        applyOptions(state, options);
      }
    },
  );
};

/** Resolves the theme again when the prop or the colours of the page change. */
const followTheme = ({ colors, mounted, read, state }: Scope): void => {
  createEffect(
    () => ({ count: colors(), theme: read().theme, xterm: mounted() }),
    ({ count, theme, xterm }) => {
      const stale =
        theme !== state.appliedTheme || count !== state.appliedScheme;
      if (xterm && stale) {
        state.appliedScheme = count;
        applyTheme(state, theme);
      }
    },
  );
};

/** Fits the terminal to its element, or gives it the size of the props. */
const followSize = ({ mounted, read, state }: Scope): void => {
  createEffect(
    () => ({
      cols: read().cols,
      fit: read().fit ?? true,
      rows: read().rows,
      xterm: mounted(),
    }),
    ({ cols, fit, rows, xterm }) => {
      state.fitEnabled = fit;
      state.fixedCols = cols;
      state.fixedRows = rows;
      if (!xterm) {
        return;
      }
      if (fit) {
        fitSession(state);
        return;
      }
      const nextCols = cols ?? xterm.cols;
      const nextRows = rows ?? xterm.rows;
      if (nextCols !== xterm.cols || nextRows !== xterm.rows) {
        xterm.resize(nextCols, nextRows);
      }
    },
  );
};

/** Loads each addon that enters the list and disposes each one that leaves. */
const followAddons = ({ mounted, read, state }: Scope): void => {
  createEffect(
    () => ({ addons: read().addons ?? EMPTY_ADDONS, xterm: mounted() }),
    ({ addons, xterm }) => {
      if (!xterm) {
        return;
      }
      for (const addon of state.loadedAddons) {
        if (!addons.includes(addon)) {
          state.loadedAddons.delete(addon);
          addon.dispose();
        }
      }
      for (const addon of addons) {
        if (!state.loadedAddons.has(addon)) {
          state.loadedAddons.add(addon);
          xterm.loadAddon(addon);
        }
      }
    },
  );
};

/** Focuses each new terminal once. A later change of the prop does nothing. */
const followAutoFocus = ({ mounted, read, state }: Scope): void => {
  createEffect(
    () => ({ autoFocus: read().autoFocus === true, xterm: mounted() }),
    ({ autoFocus, xterm }) => {
      if (xterm && xterm !== state.autoFocused) {
        state.autoFocused = xterm;
        if (autoFocus) {
          xterm.focus();
        }
      }
    },
  );
};

/** The commands. Each one reads the instance when it runs. */
const createCommands = (
  state: TerminalState,
): Pick<
  TerminalApi,
  | "blur"
  | "clear"
  | "fitToElement"
  | "focus"
  | "paste"
  | "reset"
  | "scrollToBottom"
  | "write"
  | "writeln"
> => ({
  blur: () => state.instance?.blur(),
  clear: () => state.instance?.clear(),
  fitToElement: () => {
    fitSession(state);
  },
  focus: () => state.instance?.focus(),
  paste: (data) => state.instance?.paste(data),
  reset: () => state.instance?.reset(),
  scrollToBottom: () => state.instance?.scrollToBottom(),
  write: (data, onParsed) => {
    if (state.instance) {
      state.instance.write(data, onParsed);
    } else {
      state.pending.push([data, onParsed]);
    }
  },
  writeln: (data, onParsed) => {
    if (state.instance) {
      state.instance.writeln(data, onParsed);
    } else {
      state.pending.push([data, undefined], ["\r\n", onParsed]);
    }
  },
});

/**
 * Makes the controller of one terminal.
 *
 * Call it in a component and give the result to `TerminalRootProvider`. The
 * `Terminal` component does both. Call the hook yourself when the code that
 * writes the output is not a child of the terminal.
 *
 * @param props - Reads the props. The hook reads each one in its own effect.
 * @returns The controller: state as signals, and commands.
 */
const useTerminal = (props?: Accessor<UseTerminalProps>): TerminalApi => {
  const [terminal, setTerminal] = createSignal<XTerm>();
  const [cols, setCols] = createSignal(0);
  const [rows, setRows] = createSignal(0);
  const [title, setTitle] = createSignal("");
  const [focused, setFocused] = createSignal(false);
  const [colors, setColors] = createSignal(0);
  const state = createState();
  const scope: Scope = {
    colors,
    mounted: terminal,
    read: () => props?.() ?? {},
    state,
  };

  // The handlers come first, so they are in place when a terminal mounts
  followHandlers(scope);
  followOptions(scope);
  followTheme(scope);
  followSize(scope);
  followAddons(scope);
  followAutoFocus(scope);

  const setters: TerminalSetters = {
    colorsChanged: () => {
      setColors((count) => count + 1);
    },
    setCols: (next) => {
      setCols(next);
    },
    setFocused: (next) => {
      setFocused(next);
    },
    setRows: (next) => {
      setRows(next);
    },
    setTerminal: (next) => {
      setTerminal(next);
    },
    setTitle: (next) => {
      setTitle(next);
    },
    terminalClosed: () => {
      setTerminal();
    },
  };

  return {
    ...createCommands(state),
    attach: (element) => openSession(element, state, setters),
    cols,
    focused,
    rows,
    terminal,
    title,
  };
};

export { useTerminal };
