import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { defineConfig } from 'vitest/config';
import solid from '@solidjs/vite-plugin';

export default defineConfig({
  // Turnkey client mode: no index.html and no mount file — the plugin generates
  // the entries around src/App.tsx (wrapped in src/Document.tsx) and `vite build`
  // prerenders the shell into a purely static dist/client.
  plugins: [
    // Generates src/routeTree.gen.ts from src/routes; must be registered
    // before solid().
    tanstackRouter({ target: 'solid', autoCodeSplitting: true }),
    // Client mode only: TanStack's SSR needs per-request router wiring the
    // generated streaming entry doesn't perform — see the README's SSR note.
    // serverFunctions compiles the "use server" modules under src/server and,
    // in dev, serves them at /_server. The only ones are the system shell of
    // the terminal demo, which refuse to run unless the server was started
    // with SHELL_DEMO=1 (see src/server/shell.ts).
    solid({ start: true, diagnostics: true, serverFunctions: true }),
  ],
  // Keep one copy of @ui-sdk/core shared by the app and @ui-sdk/solid in dev.
  optimizeDeps: {
    exclude: ['@ui-sdk/core'],
  },
  server: {
    port: 3000,
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./vitest-setup.ts'],
    // if you have few tests, try commenting this
    // out to improve performance:
    isolate: false,
  },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
  },
});
