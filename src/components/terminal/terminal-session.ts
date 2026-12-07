/**
 * One xterm.js instance in one element: how it is made, what it listens to
 * and how it is taken down. Nothing here is reactive. `use-terminal.ts` owns
 * the signals and the effects, and gives this file plain setters.
 */
import type { ITerminalAddon, ITheme } from "@xterm/xterm";

import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm } from "@xterm/xterm";

import type { TerminalHandlers, TerminalOptions } from "./terminal-types";

import { resolveTheme } from "./theme";

type PendingWrite = [
  data: string | Uint8Array,
  onParsed: (() => void) | undefined,
];

/**
 * What the controller knows that is not a signal. The commands read these,
 * so a command sees the terminal in the same tick as `openSession` made it.
 */
interface TerminalState {
  /** The options the instance was last given. */
  appliedOptions: TerminalOptions;
  /** The count of colour changes that the theme was last resolved at. */
  appliedScheme: number;
  appliedTheme: ITheme | undefined;
  /** The instance that `autoFocus` has already acted on. */
  autoFocused: XTerm | undefined;
  /** The value an option had before its first change, to restore it by. */
  firstValues: Map<string, unknown>;
  fitAddon: FitAddon | undefined;
  /** The size props, as the last run of their effect saw them. */
  fitEnabled: boolean;
  fixedCols: number | undefined;
  fixedRows: number | undefined;
  /** The callback props, as the last run of their effect saw them. */
  handlers: TerminalHandlers;
  host: HTMLElement | undefined;
  instance: XTerm | undefined;
  loadedAddons: Set<ITerminalAddon>;
  /** Output written while no terminal is mounted. */
  pending: PendingWrite[];
}

/** The setters of the controller's signals. */
interface TerminalSetters {
  /** The colours of the page changed, so the theme must be read again. */
  colorsChanged: () => void;
  setCols: (cols: number) => void;
  setFocused: (focused: boolean) => void;
  setRows: (rows: number) => void;
  setTerminal: (terminal: XTerm) => void;
  setTitle: (title: string) => void;
  /** The terminal was disposed. */
  terminalClosed: () => void;
}

type OptionBag = Record<string, unknown>;

const EMPTY_OPTIONS: TerminalOptions = {};

/** The options of the component where they differ from those of xterm.js. */
const DEFAULT_OPTIONS: TerminalOptions = {
  cursorBlink: true,
  fontSize: 13,
  lineHeight: 1.2,
};

/** The options that change the size of a cell, so the terminal must fit again. */
const CELL_SIZE_OPTIONS: ReadonlySet<string> = new Set([
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontWeightBold",
  "letterSpacing",
  "lineHeight",
]);

/** The attributes of the document root that a theme switch changes. */
const THEME_ATTRIBUTES = ["class", "data-theme"];

const createState = (): TerminalState => ({
  appliedOptions: EMPTY_OPTIONS,
  appliedScheme: 0,
  appliedTheme: undefined,
  autoFocused: undefined,
  firstValues: new Map(),
  fitAddon: undefined,
  fitEnabled: true,
  fixedCols: undefined,
  fixedRows: undefined,
  handlers: {},
  host: undefined,
  instance: undefined,
  loadedAddons: new Set(),
  pending: [],
});

const fitSession = (state: TerminalState): void => {
  if (state.instance && state.fitAddon && state.fitEnabled) {
    state.fitAddon.fit();
  }
};

/**
 * xterm.js paints the cells, not the padding around them. The padding shows
 * the background of the element, which comes from the design system. A
 * background from the `theme` prop must replace it there too.
 */
const paintHost = (element: HTMLElement, theme?: ITheme): void => {
  element.style.backgroundColor = theme?.background ?? "";
};

/** Gives the instance each option that differs from what it has. */
const applyOptions = (state: TerminalState, next: TerminalOptions): void => {
  const { instance } = state;
  if (!instance) {
    return;
  }
  // The option names come from the caller, so the three bags are read by key
  // oxlint-disable typescript/no-unsafe-type-assertion
  const target = instance.options as OptionBag;
  const previous = state.appliedOptions as OptionBag;
  const wanted = next as OptionBag;
  // oxlint-enable typescript/no-unsafe-type-assertion
  let cellSizeChanged = false;
  for (const key of new Set([
    ...Object.keys(previous),
    ...Object.keys(wanted),
  ])) {
    if (!state.firstValues.has(key)) {
      state.firstValues.set(key, target[key]);
    }
    const value =
      wanted[key] === undefined ? state.firstValues.get(key) : wanted[key];
    if (!Object.is(target[key], value)) {
      target[key] = value;
      cellSizeChanged ||= CELL_SIZE_OPTIONS.has(key);
    }
  }
  state.appliedOptions = next;
  if (cellSizeChanged) {
    fitSession(state);
  }
};

/** Resolves the theme again and gives it to the instance. */
const applyTheme = (state: TerminalState, theme: ITheme | undefined): void => {
  const { host, instance } = state;
  if (instance && host) {
    state.appliedTheme = theme;
    instance.options.theme = resolveTheme(host, theme);
    paintHost(host, theme);
  }
};

/**
 * The listeners read `state.handlers` when the event happens, so a new
 * callback prop needs no new listener. `dispose` on the instance removes
 * them all.
 */
const listen = (
  xterm: XTerm,
  state: TerminalState,
  setters: TerminalSetters,
): void => {
  xterm.attachCustomKeyEventHandler(
    (event) => state.handlers.onKeyEvent?.(event) ?? true,
  );
  xterm.onData((data) => state.handlers.onData?.(data));
  xterm.onBinary((data) => state.handlers.onBinary?.(data));
  xterm.onBell(() => state.handlers.onBell?.());
  xterm.onKey((event) => state.handlers.onKey?.(event));
  xterm.onSelectionChange(() => state.handlers.onSelectionChange?.());
  xterm.onScroll((position) => state.handlers.onScroll?.(position));
  xterm.onLineFeed(() => state.handlers.onLineFeed?.());
  xterm.onCursorMove(() => state.handlers.onCursorMove?.());
  xterm.onWriteParsed(() => state.handlers.onWriteParsed?.());
  xterm.onRender((range) => state.handlers.onRender?.(range));
  xterm.onTitleChange((next) => {
    setters.setTitle(next);
    state.handlers.onTitleChange?.(next);
  });
  xterm.onResize((size) => {
    setters.setCols(size.cols);
    setters.setRows(size.rows);
    state.handlers.onResize?.({ cols: size.cols, rows: size.rows });
  });
};

/** Follows the keyboard focus of the terminal. Returns the cleanup. */
const watchFocus = (xterm: XTerm, setters: TerminalSetters): (() => void) => {
  const { textarea } = xterm;
  const onFocus = (): void => {
    setters.setFocused(true);
  };
  const onBlur = (): void => {
    setters.setFocused(false);
  };
  textarea?.addEventListener("focus", onFocus);
  textarea?.addEventListener("blur", onBlur);
  return (): void => {
    textarea?.removeEventListener("focus", onFocus);
    textarea?.removeEventListener("blur", onBlur);
  };
};

/**
 * Runs `fit` when the element changes size: one fit for each frame, however
 * many times the size changes. Returns the cleanup.
 */
const watchSize = (element: HTMLElement, fit: () => void): (() => void) => {
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  observer.observe(element);
  return (): void => {
    cancelAnimationFrame(frame);
    observer.disconnect();
  };
};

/**
 * Reports a change of the colours of the page: the OS colour scheme, or a
 * theme that the app sets on the document root. Returns the cleanup.
 */
const watchColors = (onChange: () => void): (() => void) => {
  const darkScheme = matchMedia("(prefers-color-scheme: dark)");
  darkScheme.addEventListener("change", onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributeFilter: THEME_ATTRIBUTES,
  });
  return (): void => {
    darkScheme.removeEventListener("change", onChange);
    observer.disconnect();
  };
};

/**
 * Makes the instance. It reads no prop: the size comes from `state`, and the
 * colours and the font from the design system. The effects of `useTerminal`
 * give it the other props in the same tick, before the browser paints.
 */
const createInstance = (element: HTMLElement, state: TerminalState): XTerm =>
  new XTerm({
    ...DEFAULT_OPTIONS,
    // The font of the element, so the terminal uses the `font-mono` token
    fontFamily: getComputedStyle(element).fontFamily,
    ...(!state.fitEnabled && state.fixedCols !== undefined
      ? { cols: state.fixedCols }
      : {}),
    ...(!state.fitEnabled && state.fixedRows !== undefined
      ? { rows: state.fixedRows }
      : {}),
    theme: resolveTheme(element),
  });

/** A new instance has none of the props yet, so nothing is applied. */
const forgetApplied = (element: HTMLElement, state: TerminalState): void => {
  paintHost(element);
  state.appliedTheme = undefined;
  state.appliedOptions = EMPTY_OPTIONS;
  state.firstValues.clear();
};

/** Writes the output that was waiting for a terminal. */
const writePending = (xterm: XTerm, state: TerminalState): void => {
  for (const [data, onParsed] of state.pending) {
    xterm.write(data, onParsed);
  }
  state.pending = [];
};

/**
 * Makes a terminal in `element` and writes the output that was waiting.
 *
 * @param element - The element that xterm.js renders into. It must be in the
 *   document, because xterm.js measures it.
 * @param state - The controller's state. The session fills it in.
 * @param setters - The setters of the controller's signals.
 * @returns Disposes the terminal and empties the state.
 */
const openSession = (
  element: HTMLElement,
  state: TerminalState,
  setters: TerminalSetters,
): (() => void) => {
  const xterm = createInstance(element, state);
  forgetApplied(element, state);

  const fit = new FitAddon();
  xterm.loadAddon(fit);
  listen(xterm, state, setters);
  xterm.open(element);
  state.instance = xterm;
  state.host = element;
  state.fitAddon = fit;

  const cleanups = [
    watchFocus(xterm, setters),
    watchSize(element, () => {
      fitSession(state);
    }),
    watchColors(setters.colorsChanged),
  ];

  fitSession(state);
  setters.setCols(xterm.cols);
  setters.setRows(xterm.rows);
  writePending(xterm, state);
  setters.setTerminal(xterm);

  return (): void => {
    for (const cleanup of cleanups) {
      cleanup();
    }
    state.instance = undefined;
    state.host = undefined;
    state.fitAddon = undefined;
    // `dispose` also disposes the listeners and every loaded addon
    state.loadedAddons.clear();
    xterm.dispose();
    setters.setFocused(false);
    setters.terminalClosed();
  };
};

export { applyOptions, applyTheme, createState, fitSession, openSession };
export type { TerminalSetters, TerminalState };
