/**
 * The shells of the desktop app, behind IPC. The renderer has no server to
 * call, so the main process runs each shell in node-pty with the same code
 * as the server functions (`src/server/pty.ts`) and pushes its messages to
 * the window that asked for it.
 *
 * Unlike the server functions, there is no `SHELL_DEMO` switch: the app runs
 * on the machine of its user and listens on no network.
 */
import type { WebContents } from 'electron';

import { ipcMain } from 'electron';

import type { ShellEvent } from '../../src/components/terminal/shell-event';

import { resizeSession, runShell, writeSession } from '../../src/server/pty';

/** The open streams, by the key the renderer picked. */
const streams = new Map<string, AsyncIterator<ShellEvent, undefined>>();

/** Stops a shell by asking its stream to end. */
const stop = (key: string): void => {
  const stream = streams.get(key);
  if (stream) {
    streams.delete(key);
    stream.return?.().catch(console.error);
  }
};

/** Sends each message of a stream to the window, then `null` at the end. */
const pump = async (
  key: string,
  stream: AsyncIterator<ShellEvent, undefined>,
  sender: WebContents,
): Promise<void> => {
  try {
    for (let next = await stream.next(); next.done !== true; next = await stream.next()) {
      if (!sender.isDestroyed()) {
        sender.send('shell:event', key, next.value);
      }
    }
  } finally {
    streams.delete(key);
    if (!sender.isDestroyed()) {
      sender.send('shell:event', key, null);
    }
  }
};

/** Answers the shell bridge of the preload script. Call once, at startup. */
const registerShellIpc = (): void => {
  ipcMain.handle('shell:open', (event, key: string, cols: number, rows: number) => {
    if (streams.has(key)) {
      throw new Error(`A shell is already open for ${key}`);
    }
    const stream = runShell(cols, rows)[Symbol.asyncIterator]();
    streams.set(key, stream);
    // A window that closes or reloads stops its shells
    event.sender.once('destroyed', () => {
      stop(key);
    });
    pump(key, stream, event.sender).catch(console.error);
  });
  ipcMain.on('shell:close', (_event, key: string) => {
    stop(key);
  });
  ipcMain.handle('shell:write', (_event, id: string, data: string) => {
    writeSession(id, data);
  });
  ipcMain.handle('shell:resize', (_event, id: string, cols: number, rows: number) => {
    resizeSession(id, { cols, rows });
  });
};

export { registerShellIpc };
