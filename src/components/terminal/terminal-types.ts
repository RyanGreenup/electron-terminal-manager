import type {
  ITerminalAddon,
  ITerminalOptions,
  ITheme,
  Terminal as XTerm,
} from "@xterm/xterm";
import type { Accessor } from "solid-js";

/**
 * The xterm.js options that the `options` prop accepts. `theme` is its own
 * prop, because the component merges it with the design-system colours.
 */
type TerminalOptions = Omit<ITerminalOptions, "theme">;

/** The size of a terminal, in character cells. */
interface TerminalSize {
  cols: number;
  rows: number;
}

/** The callback props. Each one reports something that xterm.js did. */
interface TerminalHandlers {
  /** The process rang the bell. */
  onBell?: () => void;
  /** Binary input, such as a mouse report in a legacy encoding. */
  onBinary?: (data: string) => void;
  /** The cursor moved. */
  onCursorMove?: () => void;
  /** The user typed or pasted. Send `data` to the process. */
  onData?: (data: string) => void;
  /** A key press, with the DOM event. Prefer `onData` for input. */
  onKey?: (event: { domEvent: KeyboardEvent; key: string }) => void;
  /**
   * Runs before xterm.js handles a key event. Return `false` to keep the
   * event from the terminal, for example to leave a shortcut to the page.
   */
  onKeyEvent?: (event: KeyboardEvent) => boolean;
  /** The cursor moved to a new line. */
  onLineFeed?: () => void;
  /** xterm.js painted rows `start` to `end`. */
  onRender?: (range: { end: number; start: number }) => void;
  /** The size changed. Tell the process (`pty.resize`). */
  onResize?: (size: TerminalSize) => void;
  /** The viewport scrolled. The argument is the new top line. */
  onScroll?: (position: number) => void;
  /** The selection changed. Read it with `terminal()?.getSelection()`. */
  onSelectionChange?: () => void;
  /** The process set the title (OSC 0 or OSC 2). */
  onTitleChange?: (title: string) => void;
  /** xterm.js parsed a chunk of written data. */
  onWriteParsed?: () => void;
}

interface UseTerminalProps extends TerminalHandlers {
  /**
   * xterm.js addons. An addon is loaded when it enters the list and disposed
   * when it leaves the list or when the terminal unmounts. A disposed addon
   * cannot be loaded again: make a new instance.
   */
  addons?: readonly ITerminalAddon[];
  /** Focuses the terminal when it mounts. */
  autoFocus?: boolean;
  /** The number of columns, when `fit` is `false`. */
  cols?: number;
  /**
   * Makes the terminal fill its element: the columns and rows follow the
   * size of `TerminalContent`. With `false`, `cols` and `rows` set the size.
   *
   * @default true
   */
  fit?: boolean;
  /**
   * xterm.js options. Each entry is applied when its value changes, and an
   * entry that is removed goes back to its first value. An option that is an
   * object (`linkHandler`, `windowOptions`) is compared by identity, so keep
   * that object stable.
   */
  options?: TerminalOptions;
  /** The number of rows, when `fit` is `false`. */
  rows?: number;
  /**
   * Theme entries that replace the colours from the design system. Without
   * this prop, every colour comes from the `--terminal-*` custom properties.
   */
  theme?: ITheme;
}

/** The names of the callback props. */
const TERMINAL_HANDLER_PROPS: readonly (keyof TerminalHandlers)[] = [
  "onBell",
  "onBinary",
  "onCursorMove",
  "onData",
  "onKey",
  "onKeyEvent",
  "onLineFeed",
  "onRender",
  "onResize",
  "onScroll",
  "onSelectionChange",
  "onTitleChange",
  "onWriteParsed",
];

/** The names of the props that `useTerminal` reads. */
const USE_TERMINAL_PROPS: readonly (keyof UseTerminalProps)[] = [
  "addons",
  "autoFocus",
  "cols",
  "fit",
  "options",
  "rows",
  "theme",
  ...TERMINAL_HANDLER_PROPS,
];

interface TerminalApi {
  /**
   * Makes the terminal in `element`. `TerminalContent` calls this.
   *
   * @returns Disposes the terminal
   */
  attach: (element: HTMLElement) => () => void;
  blur: () => void;
  /**
   * Removes all lines but the one with the cursor. Like `reset`, it acts at
   * once, before xterm.js has parsed the data from earlier `write` calls. To
   * clear at a point in the stream, write the escape sequence instead.
   */
  clear: () => void;
  /** The number of columns. */
  cols: Accessor<number>;
  /**
   * Fits the terminal to its element now. The component does this itself
   * when the element changes size.
   */
  fitToElement: () => void;
  focus: () => void;
  /** Whether the terminal has the keyboard focus. */
  focused: Accessor<boolean>;
  /** Sends text as if the user pasted it. */
  paste: (data: string) => void;
  /** Resets the terminal to its first state (RIS). */
  reset: () => void;
  /** The number of rows. */
  rows: Accessor<number>;
  scrollToBottom: () => void;
  /**
   * The xterm.js instance, or `undefined` while no `TerminalContent` is
   * mounted. Use it for the parts of the xterm.js API that have no prop or
   * command here (the buffer, markers, decorations, the parser).
   */
  terminal: Accessor<XTerm | undefined>;
  /** The title that the process set, or an empty string. */
  title: Accessor<string>;
  /**
   * Writes output. Data written before the terminal mounts is kept and
   * written when it mounts. For a fast producer, use `onParsed` for flow
   * control: it runs when xterm.js has parsed the chunk.
   */
  write: (data: string | Uint8Array, onParsed?: () => void) => void;
  /** Writes output and then a line break. */
  writeln: (data: string | Uint8Array, onParsed?: () => void) => void;
}

export { TERMINAL_HANDLER_PROPS, USE_TERMINAL_PROPS };
export type {
  TerminalApi,
  TerminalHandlers,
  TerminalOptions,
  TerminalSize,
  UseTerminalProps,
};
