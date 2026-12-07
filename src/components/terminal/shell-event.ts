/**
 * The messages and the transport shared by the browser and the server. This
 * file has no code that runs, so both entries of the package can import it.
 */
import type { TerminalSize } from "./terminal-types";

/** One message of the stream of a shell. */
type ShellEvent =
  /** Output of the shell. */
  | { data: string; type: "data" }
  /** The last message: the shell ended. */
  | { code: number; type: "exit" }
  /** The first message: the id for `write` and `resize`. */
  | { id: string; shell: string; type: "open" };

/**
 * How the browser reaches a shell on the server. The package does not care
 * how: server functions, fetch, a WebSocket or an in-memory fake all fit.
 */
interface ShellTransport {
  /**
   * Starts a shell at a size and resolves to its stream. The first message
   * is `open`. Aborting the signal must end the stream, and the server must
   * then stop the shell.
   */
  open: (
    size: TerminalSize,
    signal: AbortSignal,
  ) => Promise<AsyncIterable<ShellEvent>>;
  /** Tells a running shell the new size of its terminal. */
  resize: (id: string, size: TerminalSize) => Promise<void>;
  /** Sends what the user typed or pasted to a running shell. */
  write: (id: string, data: string) => Promise<void>;
}

export type { ShellEvent, ShellTransport };
