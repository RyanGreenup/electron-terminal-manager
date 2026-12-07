import solid from '@solidjs/vite-plugin';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

import { resolve } from 'node:path';

const SERVER_SHELL = resolve('src/server/shell.ts');
const SERVER_SHELL_STUB = resolve('electron/renderer/server-shell-stub.ts');

/**
 * Gives the window a stub for the server functions of the shell. The real
 * module imports node-pty, and the window has no server to call anyway.
 */
const stubServerShell = (): Plugin => ({
  name: 'stub-server-shell',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
    return resolved?.id === SERVER_SHELL ? SERVER_SHELL_STUB : null;
  },
});

// The desktop build. The window loads a plain SPA from electron/renderer:
// the start mode of vite.config.ts makes a document shell for a server,
// and the window has no server. The shell of the terminal demo reaches the
// main process over IPC instead (electron/main/shell-ipc.ts).
export default defineConfig({
  main: {
    build: { lib: { entry: resolve('electron/main/index.ts') } },
  },
  preload: {
    build: { lib: { entry: resolve('electron/preload/index.ts') } },
  },
  renderer: {
    root: resolve('electron/renderer'),
    publicDir: resolve('public'),
    plugins: [
      stubServerShell(),
      tanstackRouter({
        target: 'solid',
        autoCodeSplitting: true,
        // Relative paths would resolve from electron/renderer
        routesDirectory: resolve('src/routes'),
        generatedRouteTree: resolve('src/routeTree.gen.ts'),
      }),
      solid(),
    ],
    // Keep one copy of @ui-sdk/core shared by the app and @ui-sdk/solid in dev.
    optimizeDeps: { exclude: ['@ui-sdk/core'] },
    build: {
      target: 'esnext',
      assetsInlineLimit: 0,
      rolldownOptions: { input: resolve('electron/renderer/index.html') },
    },
  },
});
