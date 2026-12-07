import { electronApp, is, optimizer } from '@electron-toolkit/utils';
import { BrowserWindow, app, shell } from 'electron';
import { join } from 'node:path';

import icon from '../../resources/icon.png?asset';
import { registerShellIpc } from './shell-ipc';

const APP_ID = 'com.ui-sdk.solid-showcase';
const RENDERER_URL = process.env['ELECTRON_RENDERER_URL'] ?? '';

async function createWindow(): Promise<void> {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    autoHideMenuBar: true,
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
  await (is.dev && RENDERER_URL !== ''
    ? mainWindow.loadURL(RENDERER_URL)
    : // The router keeps the route in the hash of a file URL. Starting at
      // `#/` spares it a rewrite mid-load, which aborts the load.
      mainWindow.loadFile(join(import.meta.dirname, '../renderer/index.html'), { hash: '/' }));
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
  createWindow().catch(console.error);
});
