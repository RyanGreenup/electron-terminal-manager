/**
 * Stands in for `src/server/shell.ts` in the desktop window, which has no
 * server: that module imports node-pty, which must not be bundled into a
 * page. `SystemShell` uses the shell bridge of the preload script there, so
 * nothing here runs.
 */
import type { ShellEvent } from '../../src/components/terminal/shell-event';

const NO_SERVER = 'The desktop app has no server; use the shell bridge.';

export async function shellEnabled(): Promise<boolean> {
  return false;
}

export async function openShell(_cols: number, _rows: number): Promise<AsyncIterable<ShellEvent>> {
  throw new Error(NO_SERVER);
}

export async function writeShell(_id: string, _data: string): Promise<void> {
  throw new Error(NO_SERVER);
}

export async function resizeShell(_id: string, _cols: number, _rows: number): Promise<void> {
  throw new Error(NO_SERVER);
}
