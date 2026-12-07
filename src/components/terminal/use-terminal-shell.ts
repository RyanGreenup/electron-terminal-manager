/**
 * The controller of a terminal that runs a shell through a transport. It
 * starts the shell when the terminal mounts, writes its output, sends what
 * the user types and the size, and stops the shell on unmount.
 */
import type {
  TerminalApi,
  TerminalOptions,
  TerminalSize,
} from "./terminal-types";
import type { Accessor } from "solid-js";

import { useTerminal } from "./use-terminal";
import { createEffect, createSignal } from "solid-js";

import type { ShellTransport } from "./shell-event";
import type { ShellLink } from "./shell-link";

import { createShellLink } from "./shell-link";

/** Where the shell is: starting, running, ended, or not reachable. */
type ShellConnection =
  | { code: number; state: "exited" }
  | { message: string; state: "failed" }
  | { shell: string; state: "open" }
  | { state: "connecting" };

interface UseTerminalShellProps {
  /** Options for xterm.js, as `useTerminal` takes them. */
  options?: TerminalOptions;
  /** How the shell is reached. Read when a shell starts. */
  transport: ShellTransport;
}

interface TerminalShellApi {
  connection: Accessor<ShellConnection>;
  /** Clears the terminal and starts a new shell. */
  restart: () => void;
  terminal: TerminalApi;
}

interface Session {
  link: ShellLink;
  setConnection: (connection: ShellConnection) => void;
  signal: AbortSignal;
  /** The size of the terminal when the shell starts. */
  size: TerminalSize;
  terminal: TerminalApi;
  transport: ShellTransport;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Starts a shell at the size of the terminal and writes its output until
 * the shell ends or the signal aborts. An abort ends the stream, and the
 * server then stops the shell.
 */
const runSession = async (session: Session): Promise<void> => {
  const { link, setConnection, signal, terminal, transport } = session;
  try {
    const stream = await transport.open(session.size, signal);
    for await (const event of stream) {
      if (event.type === "open") {
        link.open(event.id);
        setConnection({ shell: event.shell, state: "open" });
      } else if (event.type === "data") {
        terminal.write(event.data);
      } else {
        setConnection({ code: event.code, state: "exited" });
      }
    }
  } catch (error) {
    if (!signal.aborted) {
      setConnection({ message: messageOf(error), state: "failed" });
    }
  } finally {
    link.close();
  }
};

/**
 * Makes a terminal that runs a shell through `transport`.
 *
 * @param props - A function that returns the transport and the options.
 * @returns The terminal, the state of the connection and `restart`.
 */
const useTerminalShell = (
  props: () => UseTerminalShellProps,
): TerminalShellApi => {
  const [connection, setConnection] = createSignal<ShellConnection>({
    state: "connecting",
  });
  // A new number starts a new shell
  const [run, setRun] = createSignal(0);
  // Each shell has its own link, so the end of an old shell cannot touch
  // the input of the one that replaced it
  const current: { link?: ShellLink } = {};

  const terminal = useTerminal(() => ({
    onData: (data: string): void => {
      current.link?.send(data);
    },
    onResize: (size): void => {
      current.link?.resize(size);
    },
    options: props().options ?? {},
  }));

  /** Starts a shell. Returns the function that ends it. */
  const connect = (size: TerminalSize): (() => void) => {
    const controller = new AbortController();
    const { transport } = props();
    const link = createShellLink(transport);
    current.link = link;
    // oxlint-disable-next-line typescript/no-floating-promises -- `runSession` reports its own errors
    runSession({
      link,
      setConnection: (next) => {
        setConnection(next);
      },
      signal: controller.signal,
      size,
      terminal,
      transport,
    });
    return (): void => {
      controller.abort();
    };
  };

  // Starts a shell when the terminal mounts. The cleanup aborts the
  // stream, on unmount and before a restart.
  createEffect(
    () => ({ count: run(), xterm: terminal.terminal() }),
    ({ xterm }) =>
      xterm ? connect({ cols: xterm.cols, rows: xterm.rows }) : undefined,
  );

  const restart = (): void => {
    terminal.reset();
    setConnection({ state: "connecting" });
    setRun((count) => count + 1);
    terminal.focus();
  };

  return { connection, restart, terminal };
};

export { useTerminalShell };
export type { ShellConnection, TerminalShellApi, UseTerminalShellProps };
