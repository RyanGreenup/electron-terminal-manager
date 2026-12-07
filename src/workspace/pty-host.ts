/**
 * Where the terminal panes get their shells. In the desktop app the main
 * process owns the ptys and the preload script exposes them as `ptyBridge`
 * (`electron/main/pty-ipc.ts`). In a browser there is no pty, so the panes
 * run the pretend shell of the showcase instead.
 */
import type { ShellTransport } from "../components/terminal/shell-event";

import { createPretendTransport } from "../components/terminal/pretend-transport";

interface SpawnOptions {
  /** The directory to start in. The host falls back to the home directory. */
  cwd?: string;
  cols: number;
  rows: number;
}

interface Spawned {
  id: string;
  /** The directory the shell started in. */
  cwd: string;
  /** The home directory, to show paths under it with a tilde. */
  home: string;
  shell: string;
}

interface PtyHost {
  spawn: (options: SpawnOptions) => Promise<Spawned>;
  write: (id: string, data: string) => void;
  resize: (id: string, cols: number, rows: number) => void;
  kill: (id: string) => void;
  /** The working directory of the shell now, where the host can tell. */
  cwd: (id: string) => Promise<string | undefined>;
  /** Output of a shell. Output from before the call is delivered to it. */
  onData: (id: string, listener: (data: string) => void) => () => void;
  onExit: (id: string, listener: (code: number) => void) => () => void;
  /** Hands a URL to the browser of the system. */
  openExternal: (url: string) => void;
}

/** Runs the shells of a `ShellTransport` behind the pty interface. */
const fromTransport = (transport: ShellTransport): PtyHost => {
  const controllers = new Map<string, AbortController>();
  const dataListeners = new Map<string, (data: string) => void>();
  const exitListeners = new Map<string, (code: number) => void>();
  const early = new Map<string, string[]>();

  const pump = async (
    id: string,
    iterator: AsyncIterator<unknown>,
  ): Promise<void> => {
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- one message at a time, in order
      const next = await iterator.next();
      if (next.done) {
        return;
      }
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the transport's messages
      const event = next.value as {
        type: string;
        data?: string;
        code?: number;
      };
      if (event.type === "data" && event.data !== undefined) {
        const listener = dataListeners.get(id);
        if (listener) {
          listener(event.data);
        } else {
          early.set(id, [...(early.get(id) ?? []), event.data]);
        }
      } else if (event.type === "exit") {
        exitListeners.get(id)?.(event.code ?? 0);
        return;
      }
    }
  };

  return {
    cwd: () => Promise.resolve(undefined),
    kill: (id) => {
      controllers.get(id)?.abort();
      controllers.delete(id);
    },
    onData: (id, listener) => {
      dataListeners.set(id, listener);
      for (const data of early.get(id) ?? []) {
        listener(data);
      }
      early.delete(id);
      return () => dataListeners.delete(id);
    },
    onExit: (id, listener) => {
      exitListeners.set(id, listener);
      return () => exitListeners.delete(id);
    },
    openExternal: (url) => {
      globalThis.open(url, "_blank", "noopener");
    },
    resize: (id, cols, rows) => {
      transport.resize(id, { cols, rows }).catch(console.error);
    },
    spawn: async ({ cols, rows }) => {
      const controller = new AbortController();
      const stream = await transport.open({ cols, rows }, controller.signal);
      const iterator = stream[Symbol.asyncIterator]();
      const first = await iterator.next();
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the first message is `open`
      const open = first.value as { id: string; shell: string };
      controllers.set(open.id, controller);
      pump(open.id, iterator).catch(() => {});
      return { cwd: "~", home: "", id: open.id, shell: open.shell };
    },
    write: (id, data) => {
      transport.write(id, data).catch(console.error);
    },
  };
};

let fallback: PtyHost | undefined;

/** The pty host of this window: the desktop app's, or the pretend one. */
const ptyHost = (): PtyHost => {
  const bridge = (globalThis as { ptyBridge?: PtyHost }).ptyBridge;
  if (bridge) {
    return bridge;
  }
  fallback ??= fromTransport(createPretendTransport());
  return fallback;
};

/** Whether the shells are real ones, of this machine. */
const hasRealPtys = (): boolean =>
  (globalThis as { ptyBridge?: PtyHost }).ptyBridge !== undefined;

export { hasRealPtys, ptyHost };
export type { PtyHost, SpawnOptions, Spawned };
