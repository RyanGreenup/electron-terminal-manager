/**
 * The ptys of the workspace's terminal panes. The main process owns each
 * shell in node-pty; the window asks for them over IPC through the
 * `ptyBridge` of the preload script (`src/workspace/pty-host.ts` has the
 * interface).
 *
 * Shells start as login shells, so a window opened from the Finder or the
 * Dock gets the PATH of the user's profile, not launchd's bare one.
 */
import type { WebContents } from 'electron';
import type { IPty } from 'node-pty';

import { ipcMain, shell } from 'electron';
import { spawn } from 'node-pty';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { readlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename } from 'node:path';
import process from 'node:process';

interface Session {
  pty: IPty;
  owner: WebContents;
}

const MAX_CELLS = 1000;
const sessions = new Map<string, Session>();

const cells = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_CELLS
    ? value
    : fallback;

const isDirectory = (path: unknown): path is string => {
  try {
    return typeof path === 'string' && path !== '' && statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** The working directory of a process: /proc on Linux, lsof on macOS. */
const cwdOf = async (pid: number): Promise<string | undefined> => {
  if (process.platform === 'linux') {
    return readlink(`/proc/${String(pid)}/cwd`).catch(() => undefined);
  }
  if (process.platform === 'darwin') {
    // oxlint-disable-next-line promise/avoid-new -- execFile reports through a callback
    return new Promise((resolve) => {
      execFile('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], (error, stdout) => {
        const line = error ? undefined : stdout.split('\n').find((each) => each.startsWith('n'));
        resolve(line?.slice(1));
      });
    });
  }
  return undefined;
};

/** Stops every shell of a window, such as when it closes or reloads. */
const killAllOf = (owner: WebContents): void => {
  for (const [id, session] of sessions) {
    if (session.owner === owner) {
      sessions.delete(id);
      session.pty.kill();
    }
  }
};

const watched = new WeakSet<WebContents>();

const watchOwner = (owner: WebContents): void => {
  if (watched.has(owner)) {
    return;
  }
  watched.add(owner);
  owner.once('destroyed', () => {
    killAllOf(owner);
  });
  // A reload makes a new page, which starts its own shells
  owner.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) {
      killAllOf(owner);
    }
  });
};

/** Lets the window start, drive and stop shells, and open links in the OS. */
const registerPtyIpc = (): void => {
  ipcMain.handle(
    'pty:spawn',
    (event, options: { cwd?: unknown; cols?: unknown; rows?: unknown }) => {
      const owner = event.sender;
      watchOwner(owner);
      const home = homedir();
      const cwd = isDirectory(options.cwd) ? options.cwd : home;
      const file =
        process.env['SHELL'] ?? (process.platform === 'win32' ? 'powershell.exe' : '/bin/sh');
      const pty = spawn(file, process.platform === 'win32' ? [] : ['-l'], {
        cols: cells(options.cols, 80),
        cwd,
        env: {
          ...process.env,
          COLORTERM: 'truecolor',
          TERM_PROGRAM: 'niri-strip',
        },
        name: 'xterm-256color',
        rows: cells(options.rows, 24),
      });
      const id = randomUUID();
      sessions.set(id, { owner, pty });
      pty.onData((data) => {
        if (!owner.isDestroyed()) {
          owner.send('pty:data', id, data);
        }
      });
      pty.onExit(({ exitCode }) => {
        sessions.delete(id);
        if (!owner.isDestroyed()) {
          owner.send('pty:exit', id, exitCode);
        }
      });
      return { cwd, home, id, shell: basename(file) };
    },
  );

  ipcMain.on('pty:write', (_event, id: string, data: unknown) => {
    if (typeof data === 'string') {
      sessions.get(id)?.pty.write(data);
    }
  });

  ipcMain.on('pty:resize', (_event, id: string, cols: unknown, rows: unknown) => {
    sessions.get(id)?.pty.resize(cells(cols, 80), cells(rows, 24));
  });

  ipcMain.on('pty:kill', (_event, id: string) => {
    const session = sessions.get(id);
    sessions.delete(id);
    session?.pty.kill();
  });

  ipcMain.handle('pty:cwd', async (_event, id: string) => {
    const session = sessions.get(id);
    return session ? cwdOf(session.pty.pid) : undefined;
  });

  ipcMain.on('app:open-external', (_event, url: unknown) => {
    // Only web links: a file: or custom-scheme URL could run something
    if (typeof url === 'string' && /^https?:\/\//iu.test(url)) {
      shell.openExternal(url).catch(console.error);
    }
  });
};

export { registerPtyIpc };
