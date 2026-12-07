import { electronApp, is, optimizer } from '@electron-toolkit/utils';
import { BrowserWindow, app, shell } from 'electron';
import { join } from 'node:path';

import icon from '../../resources/icon.png?asset';
import { registerPtyIpc } from './pty-ipc';
import { registerShellIpc } from './shell-ipc';

const APP_ID = 'com.ui-sdk.solid-showcase';
const RENDERER_URL = process.env['ELECTRON_RENDERER_URL'] ?? '';

async function createWindow(): Promise<void> {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#09090b',
    title: 'Workspace',
    // On a Mac the traffic lights sit in the workspace's top bar
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const } : {}),
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.mjs'),
      // The preload script is an ES module, which a sandbox cannot load
      sandbox: false,
    },
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(console.error);
    return { action: 'deny' };
  });

  // The dev server of electron-vite in development, the built files after
  // The window opens on the workspace; the showcase stays a link away
  await (is.dev && RENDERER_URL !== ''
    ? mainWindow.loadURL(`${RENDERER_URL}/workspace`)
    : // The router keeps the route in the hash of a file URL. Starting at a
      // full route spares it a rewrite mid-load, which aborts the load.
      mainWindow.loadFile(join(import.meta.dirname, '../renderer/index.html'), {
        hash: '/workspace',
      }));
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('browser-window-created', (_, window) => {
  // F12 toggles DevTools in development; reload shortcuts are off in production
  optimizer.watchWindowShortcuts(window);
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch(console.error);
  }
});

// Awaiting app.whenReady() at the top level deadlocks an ESM main entry
app.on('ready', () => {
  electronApp.setAppUserModelId(APP_ID);
  registerShellIpc();
  registerPtyIpc();
  createWindow().catch(console.error);
});
