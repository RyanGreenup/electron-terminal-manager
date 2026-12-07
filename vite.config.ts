import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { defineConfig } from 'vitest/config';
import solid from '@solidjs/vite-plugin';
import type { Plugin } from 'vite';

// lucide-solid's shared Icon and context modules target Solid 1.x. Every icon
// imports them by a relative path, so swap those two for the 2.0 versions in
// src/lib/lucide-solid.tsx and keep lucide's per-icon path data as it is.
function lucideSolid2(): Plugin {
  return {
    name: 'lucide-solid-2',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (importer?.includes('/lucide-solid/dist/') && /^(\.\.?\/)+(Icon|context)(\.jsx)?$/.test(source)) {
        return this.resolve('/src/lib/lucide-solid.tsx');
      }
      return null;
    },
  };
}

export default defineConfig({
  // Turnkey client mode: no index.html and no mount file — the plugin generates
  // the entries around src/App.tsx (wrapped in src/Document.tsx) and `vite build`
  // prerenders the shell into a purely static dist/client.
  plugins: [
    lucideSolid2(),
    // Generates src/routeTree.gen.ts from src/routes; must be registered
    // before solid().
    tanstackRouter({ target: 'solid', autoCodeSplitting: true }),
    // Client mode only: TanStack's SSR needs per-request router wiring the
    // generated streaming entry doesn't perform — see the README's SSR note.
    solid({ start: true, diagnostics: true }),
  ],
  // Keep one copy of @ui-sdk/core shared by the app and @ui-sdk/solid in dev.
  optimizeDeps: {
    // lucide-solid is compiled from source so lucideSolid2 can rewrite it.
    exclude: ['@ui-sdk/core', 'lucide-solid'],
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
