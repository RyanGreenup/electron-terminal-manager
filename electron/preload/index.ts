import type { IpcRendererEvent } from 'electron';

import { electronAPI } from '@electron-toolkit/preload';
import { contextBridge, ipcRenderer } from 'electron';

import type { ShellBridge } from '../../src/components/terminal/shell-bridge';
import type { ShellEvent } from '../../src/components/terminal/shell-event';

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

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('electron', electronAPI);
  contextBridge.exposeInMainWorld('shellBridge', shellBridge);
} else {
  Object.assign(globalThis, { electron: electronAPI, shellBridge });
}
