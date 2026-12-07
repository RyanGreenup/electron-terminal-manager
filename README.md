## Solid `with-tanstack-router` template

This is `basic` with the routing layer swapped for [TanStack Router](https://tanstack.com/router)'s Solid adapter — same demo, same tests, but routing, data loading, and navigation are TanStack's own mental model, not `@solidjs/router`'s. It doubles as the "bring your own router" documentation for the Solid 2.0 turnkey stack.

**Deployment contract** (inherited from `basic`): zero server dependencies — `vite build` emits a purely static site; deploy `dist/client` anywhere. No server, no `start` script: Node hosts that run `npm start` after building (Firebase App Hosting, most buildpacks) need either the platform's static product or the SSR flip — see `basic`'s README.

## Who owns what

- **`@solidjs/vite-plugin` owns** the compile and the app shell: the JSX transform (including TanStack's own components — the adapter ships Solid source through its `solid` export condition and compiles like your code), the turnkey entries around `src/App.tsx`, and the `src/Document.tsx` document shell. It neither knows nor cares which router renders inside.
- **TanStack owns** everything routing: the route files under `src/routes` (their naming convention — `__root.tsx`, `index.tsx`, `users.$id.tsx`), loaders, and navigation. `@tanstack/router-plugin` in `vite.config.ts` watches those files and regenerates `src/routeTree.gen.ts`, the typed route tree `src/App.tsx` feeds to `createRouter`.

## The TanStack idioms in this template

- **Typesafe navigation**: `<Link to="/users/$id" params={{ id: '1' }}>` typechecks `to` and `params` against the actual route tree, via the `Register` interface augmentation in `src/App.tsx`. A typo'd path is a compile error.
- **Loader-driven data**: `src/routes/users.$id.tsx` declares `loader: ({ params }) => fetchUser(params.id)` — the router starts it when navigation begins, caches it per params, and `Route.useLoaderData()` hands the component typed, already-loaded data (an accessor, reactive to param changes).
- **Head management**: routes declare `head` options; `<HeadContent />` in the root route renders the matched routes' titles. (`@solidjs/meta` is not used here — head management is part of what the router owns.)
- **Route-level code splitting**: `autoCodeSplitting: true` splits each route's component out of the entry automatically.

## SSR note

This template ships client-mode (`start: true` without `ssr`). TanStack's SSR model needs per-request router wiring — create the router, `await router.load()` for the matched route's loaders, dehydrate state into the stream — which the plugin's generated streaming entry does not perform for third-party routers today. Flipping `ssr: true` as-is renders a 500 (`RouterProvider` reads router state that only `load()` initializes). When the adapter's SSR utilities stabilize, this template can grow the flip; until then the honest posture is the static shell.

## Usage

Those templates dependencies are maintained via [pnpm](https://pnpm.io) via `pnpm up -Lri`.

This is the reason you see a `pnpm-lock.yaml`. That being said, any package manager will work. This file can be safely be removed once you clone a template.

```bash
$ npm install # or pnpm install or yarn install
```

### Learn more on the [Solid Website](https://solidjs.com) and come chat with us on our [Discord](https://discord.com/invite/solidjs)

## Available Scripts

In the project directory, you can run:

### `npm run dev`

Runs the app in the development mode.<br>
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits (`routeTree.gen.ts` regenerates as you add route files).<br>

### `npm run build`

Builds the static production site to `dist/client`, routes code-split.

### `npm run serve`

Serves the production build locally.

### `npm test`

Runs the test suite.

## Deployment

Deploy the `dist/client` folder to any static host provider (netlify, surge, now, etc.)

## This project was created with the [Solid CLI](https://github.com/solidjs-community/solid-cli)

## Desktop app (Electron)

The same app runs as an Electron window, built by `electron-vite` from
`electron.vite.config.ts`:

- `pnpm electron:dev` runs it against the dev server, with HMR.
- `pnpm electron:build` builds `out/`, and `pnpm electron:start` runs that build.
- `pnpm electron:package` makes an unpacked app in `release/`, and
  `pnpm electron:dist` makes the installers of `electron-builder.yml`.

The window loads a plain SPA from `electron/renderer` (no server, so the route
lives in the URL hash). The system shell of the terminal demo reaches the main
process through the preload bridge (`electron/preload`) instead of server
functions: `electron/main/shell-ipc.ts` runs it in node-pty, and needs no
`SHELL_DEMO` switch, since the app listens on no network.

## Workspace strip

The desktop app opens on `#/workspace`: a Niri-style strip of columns. The
code is in `src/workspace/`. In a browser, `/workspace` shows the same strip
with the pretend shell instead of real ones.

- Workspaces stack vertically. Columns sit on a strip that scrolls sideways,
  only as far as it takes to show the focused column.
- Panes split inside a column and hold tabs. Terminals are real shells
  (node-pty in the main process, `electron/main/pty-ipc.ts`).
- The layout is saved to localStorage and restored on start. A restored
  terminal starts a new shell in the directory its last one was in.

Every chord uses `Mod`, which is Alt (Option on a Mac). To use another key,
run `localStorage.setItem("workspace.mod", "Meta")` (or `"Ctrl"`) in the
DevTools console (F12 in development) and reload. The keymap is the list in
`src/workspace/keymap.ts`; the key bar shows it.

| Keys                          | Does                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| Mod+H / Mod+L, Mod+Left/Right | focus the column left / right                                                            |
| Mod+I / Mod+U, Mod+Up/Down    | focus the workspace above / below                                                        |
| Mod+K / Mod+J                 | focus the pane above / below, or past the top or bottom pane the workspace above / below |
| Mod+Shift+H / Mod+Shift+L     | focus the pane left / right                                                              |
| Mod+1 to Mod+9                | jump to a workspace                                                                      |
| Mod+T / Mod+W                 | new terminal / web view column                                                           |
| Mod+V / Mod+B                 | split down / right                                                                       |
| Mod+Shift+T, Mod+[ / Mod+]    | new tab, previous / next tab                                                             |
| Mod+R                         | cycle the column width                                                                   |
| Mod+Ctrl+H / Mod+Ctrl+L       | move the column left / right                                                             |
| Mod+Q                         | close the focused pane                                                                   |
| Mod+N                         | new workspace                                                                            |

### On a Mac

Build it on the Mac itself: node-pty ships prebuilt binaries for macOS, and
electron-builder makes a DMG only on macOS.

```sh
pnpm install
pnpm electron:dist   # release/*.dmg, or `pnpm electron:package` for the .app
```

The build is not signed, so the first start needs a right-click, then Open.
Shells start as login shells, so they get your PATH even when the app is
opened from the Dock.
