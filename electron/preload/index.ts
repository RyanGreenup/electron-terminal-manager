import type { IpcRendererEvent } from 'electron';

import { electronAPI } from '@electron-toolkit/preload';
import { contextBridge, ipcRenderer } from 'electron';

import type { ShellBridge } from '../../src/components/terminal/shell-bridge';
import type { ShellEvent } from '../../src/components/terminal/shell-event';
import type { PtyHost } from '../../src/workspace/pty-host';

/** The shell bridge that `SystemShell` looks for on `window`. */
const shellBridge: ShellBridge = {
  close: (key) => {
    ipcRenderer.send('shell:close', key);
  },
  listen: (key, listener) => {
    const onEvent = (_event: IpcRendererEvent, from: string, message: ShellEvent | null): void => {
      if (from === key) {
        listener(message);
      }
    };
    ipcRenderer.on('shell:event', onEvent);
    return () => {
      ipcRenderer.off('shell:event', onEvent);
    };
  },
  open: async (key, cols, rows) => {
    await ipcRenderer.invoke('shell:open', key, cols, rows);
  },
  resize: async (id, cols, rows) => {
    await ipcRenderer.invoke('shell:resize', id, cols, rows);
  },
  write: async (id, data) => {
    await ipcRenderer.invoke('shell:write', id, data);
  },
};

/** Output and exits by pty id. Output before a listener comes is kept for it. */
const dataListeners = new Map<string, (data: string) => void>();
const exitListeners = new Map<string, (code: number) => void>();
const early = new Map<string, string[]>();

ipcRenderer.on('pty:data', (_event, id: string, data: string) => {
  const listener = dataListeners.get(id);
  if (listener) {
    listener(data);
  } else {
    early.set(id, [...(early.get(id) ?? []), data]);
  }
});

ipcRenderer.on('pty:exit', (_event, id: string, code: number) => {
  early.delete(id);
  exitListeners.get(id)?.(code);
});

/** The ptys of the main process, for the workspace's terminal panes. */
const ptyBridge: PtyHost = {
  cwd: async (id) => ipcRenderer.invoke('pty:cwd', id),
  kill: (id) => {
    dataListeners.delete(id);
    exitListeners.delete(id);
    early.delete(id);
    ipcRenderer.send('pty:kill', id);
  },
  onData: (id, listener) => {
    dataListeners.set(id, listener);
    for (const data of early.get(id) ?? []) {
      listener(data);
    }
    early.delete(id);
    return () => {
      dataListeners.delete(id);
    };
  },
  onExit: (id, listener) => {
    exitListeners.set(id, listener);
    return () => {
      exitListeners.delete(id);
    };
  },
  openExternal: (url) => {
    ipcRenderer.send('app:open-external', url);
  },
  resize: (id, cols, rows) => {
    ipcRenderer.send('pty:resize', id, cols, rows);
  },
  spawn: async (options) => ipcRenderer.invoke('pty:spawn', options),
  write: (id, data) => {
    ipcRenderer.send('pty:write', id, data);
  },
};

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('electron', electronAPI);
  contextBridge.exposeInMainWorld('shellBridge', shellBridge);
  contextBridge.exposeInMainWorld('ptyBridge', ptyBridge);
} else {
  Object.assign(globalThis, { electron: electronAPI, ptyBridge, shellBridge });
}
