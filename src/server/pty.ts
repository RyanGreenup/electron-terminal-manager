/**
 * Shells of this machine, each in a pseudo-terminal from `node-pty`. This is
 * the server half of `src/components/terminal`, for Node only.
 *
 * `node-pty` is an optional peer dependency: an app that imports this entry
 * installs it, and its package manager must be allowed to run its native
 * build (`allowBuilds` in `pnpm-workspace.yaml`).
 *
 * SECURITY: these functions give a shell as the user that runs the server.
 * They do no access check of their own. The app that exposes them to the
 * network decides who may call them.
 */
import type { IPty } from "node-pty";

import { spawn } from "node-pty";
import { randomUUID } from "node:crypto";
import process from "node:process";

import type { ShellEvent } from "../components/terminal/shell-event";

type Resolve = (result: IteratorResult<ShellEvent, undefined>) => void;

/** What the stream of one shell holds between two reads of the client. */
interface Channel {
  ended: boolean;
  /** The shell is told to stop writing while the client reads too slowly. */
  paused: boolean;
  queue: ShellEvent[];
  /** The read of the client that waits for the next message. */
  waiting?: Resolve;
}

const DEFAULT_COLS = 80;
const DEFAULT_ROWS = 24;
const MAX_CELLS = 1000;
/** The queue length at which the shell is paused, and at which it resumes. */
const HIGH_WATER = 256;
const LOW_WATER = 64;

const DONE: IteratorResult<ShellEvent, undefined> = {
  done: true,
  value: undefined,
};

/** What every copy of this module in the process shares. */
interface Registry {
  /** Whether the exit handler is registered. */
  exitHook: boolean;
  sessions: Map<string, IPty>;
}

const REGISTRY_KEY = Symbol.for("showcase.terminal-shell.sessions");

/**
 * The running shells, kept on `globalThis` and not in this module. The dev
 * server can evaluate a module again (on an edit, or for another request),
 * and a table in the module would then be a new, empty one: the shell of an
 * open stream would be out of reach of `writeSession`.
 */
const registry = (): Registry => {
  // `globalThis` has no type for a key that only this module knows
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const holder = globalThis as { [REGISTRY_KEY]?: Registry };
  holder[REGISTRY_KEY] ??= { exitHook: false, sessions: new Map() };
  return holder[REGISTRY_KEY];
};

const { sessions } = registry();

/** Keeps a size from the client inside what a terminal can have. */
const cells = (value: number, fallback: number): number =>
  Number.isInteger(value) && value > 0 && value <= MAX_CELLS ? value : fallback;

/** Stops every shell when the server stops. Registered with the first shell. */
const stopAllOnExit = (): void => {
  const shared = registry();
  if (shared.exitHook) {
    return;
  }
  shared.exitHook = true;
  process.once("exit", () => {
    for (const pty of sessions.values()) {
      pty.kill();
    }
  });
};

/** Gives a message to the waiting read, or keeps it for the next one. */
const push = (channel: Channel, pty: IPty, event: ShellEvent): void => {
  if (channel.waiting) {
    channel.waiting({ done: false, value: event });
    delete channel.waiting;
    return;
  }
  channel.queue.push(event);
  if (channel.queue.length > HIGH_WATER && !channel.paused && !channel.ended) {
    channel.paused = true;
    pty.pause();
  }
};

/** The next message, now if there is one, or when the shell writes it. */
const read = (
  channel: Channel,
  pty: IPty,
): Promise<IteratorResult<ShellEvent, undefined>> => {
  const event = channel.queue.shift();
  if (event) {
    if (channel.paused && !channel.ended && channel.queue.length < LOW_WATER) {
      channel.paused = false;
      pty.resume();
    }
    return Promise.resolve({ done: false, value: event });
  }
  if (channel.ended) {
    return Promise.resolve(DONE);
  }
  // oxlint-disable-next-line promise/avoid-new -- the shell resolves it from a callback
  return new Promise<IteratorResult<ShellEvent, undefined>>((resolve) => {
    channel.waiting = resolve;
  });
};

/**
 * Runs the shell of the user that runs the server, in that user's home
 * directory, and gives its output as a stream. Stop reading the stream to
 * stop the shell.
 *
 * The iterator is written by hand, not as a generator. A generator that
 * waits for output does not see `return()` until the next output arrives, so
 * a shell that prints nothing would outlive a client that left. Here
 * `return()` stops the shell at once.
 *
 * @param cols - The number of columns of the terminal.
 * @param rows - The number of rows of the terminal.
 * @returns The stream. Its first message has the id of the session.
 */
const runShell = (
  cols: number,
  rows: number,
): AsyncIterable<ShellEvent, undefined> => {
  stopAllOnExit();
  const shell = process.env["SHELL"] ?? "/bin/sh";
  const pty = spawn(shell, [], {
    cols: cells(cols, DEFAULT_COLS),
    cwd: process.env["HOME"] ?? process.cwd(),
    env: { ...process.env, COLORTERM: "truecolor" },
    name: "xterm-256color",
    rows: cells(rows, DEFAULT_ROWS),
  });
  const id = randomUUID();
  sessions.set(id, pty);
  const channel: Channel = {
    ended: false,
    paused: false,
    queue: [{ id, shell, type: "open" }],
  };

  pty.onData((data) => {
    push(channel, pty, { data, type: "data" });
  });
  // node-pty reports the exit after the last output
  pty.onExit(({ exitCode }) => {
    channel.ended = true;
    sessions.delete(id);
    push(channel, pty, { code: exitCode, type: "exit" });
  });

  /** The client stopped reading: stop the shell and end a waiting read. */
  const stop = (): void => {
    if (!channel.ended) {
      channel.ended = true;
      sessions.delete(id);
      pty.kill();
    }
    channel.queue.length = 0;
    channel.waiting?.(DONE);
    delete channel.waiting;
  };

  return {
    [Symbol.asyncIterator]: () => ({
      next: () => read(channel, pty),
      return: () => {
        stop();
        return Promise.resolve(DONE);
      },
    }),
  };
};

/**
 * Sends input to a shell. Does nothing for an id that has ended.
 *
 * @param id - The id from the `open` message.
 * @param data - What the user typed or pasted.
 */
const writeSession = (id: string, data: string): void => {
  sessions.get(id)?.write(data);
};

/**
 * Sets the size of the terminal of a shell.
 *
 * @param id - The id from the `open` message.
 * @param size - The new size, in cells.
 * @param size.cols - The number of columns.
 * @param size.rows - The number of rows.
 */
const resizeSession = (
  id: string,
  size: { cols: number; rows: number },
): void => {
  sessions
    .get(id)
    ?.resize(cells(size.cols, DEFAULT_COLS), cells(size.rows, DEFAULT_ROWS));
};

export { resizeSession, runShell, writeSession };
export type { ShellEvent } from "../components/terminal/shell-event";
