/**
 * The shell of the desktop app: the preload script of Electron puts this on
 * `window.shellBridge`, and the main process runs the shell in node-pty. In
 * a browser it is not there, and the system shell goes through server
 * functions instead.
 *
 * A stream is named by a key that the renderer picks, so the renderer can
 * listen before the shell starts and miss no output.
 */
import type { ShellEvent } from './shell-event';

interface ShellBridge {
  /** Stops the shell of a stream and ends the stream. */
  close: (key: string) => void;
  /** Calls `listener` with each message of a stream. Returns the unsubscribe. */
  listen: (key: string, listener: (event: ShellEvent | null) => void) => () => void;
  /** Starts a shell. Its messages go to the listeners of `key`; `null` ends them. */
  open: (key: string, cols: number, rows: number) => Promise<void>;
  resize: (id: string, cols: number, rows: number) => Promise<void>;
  write: (id: string, data: string) => Promise<void>;
}

/** The bridge, when the page runs in the desktop app. */
const shellBridge = (): ShellBridge | undefined =>
  (globalThis as { shellBridge?: ShellBridge }).shellBridge;

export { shellBridge };
export type { ShellBridge };
