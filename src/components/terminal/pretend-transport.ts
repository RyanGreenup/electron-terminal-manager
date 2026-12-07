/**
 * A transport with no server: each shell is the pretend shell of the
 * terminal demos, running in the page. It shows `TerminalShell` working in a
 * static build, and is the shape a real transport takes.
 */
import type { ShellEvent, ShellTransport } from "./shell-event";

import type { Shell } from "./pretend-shell";

import { createShell } from "./pretend-shell";

type Resolve = (result: IteratorResult<ShellEvent, undefined>) => void;

/** The stream of one shell between two reads. */
interface Channel {
  ended: boolean;
  queue: ShellEvent[];
  waiting: Resolve | undefined;
}

const DONE: IteratorResult<ShellEvent, undefined> = {
  done: true,
  value: undefined,
};

/** Gives the next message to a waiting read, or ends it. */
const deliver = (channel: Channel): void => {
  const { waiting } = channel;
  if (!waiting) {
    return;
  }
  const event = channel.queue.shift();
  if (event) {
    channel.waiting = undefined;
    waiting({ done: false, value: event });
  } else if (channel.ended) {
    channel.waiting = undefined;
    waiting(DONE);
  }
};

/**
 * Makes a transport whose shells run in the page.
 *
 * @returns The transport.
 */
const createPretendTransport = (): ShellTransport => {
  const shells = new Map<string, { channel: Channel; shell: Shell }>();
  let count = 0;

  const emit = (id: string, data: string): void => {
    const entry = shells.get(id);
    if (entry && data !== "") {
      entry.channel.queue.push({ data, type: "data" });
      deliver(entry.channel);
    }
  };

  return {
    open: async (_size, signal) => {
      count += 1;
      const id = `pretend-${String(count)}`;
      const shell = createShell();
      const channel: Channel = {
        ended: false,
        queue: [
          { id, shell: "pretend shell", type: "open" },
          { data: shell.start(), type: "data" },
        ],
        waiting: undefined,
      };
      shells.set(id, { channel, shell });
      signal.addEventListener("abort", () => {
        channel.ended = true;
        shells.delete(id);
        deliver(channel);
      });
      await Promise.resolve();
      return {
        [Symbol.asyncIterator]: () => ({
          next: () =>
            // oxlint-disable-next-line promise/avoid-new -- `deliver` resolves it
            new Promise<IteratorResult<ShellEvent, undefined>>((resolve) => {
              channel.waiting = resolve;
              deliver(channel);
            }),
        }),
      };
    },
    // The pretend shell draws for any width
    resize: async () => {
      await Promise.resolve();
    },
    write: async (id, data) => {
      const entry = shells.get(id);
      if (entry) {
        emit(id, entry.shell.input(data));
      }
      await Promise.resolve();
    },
  };
};

export { createPretendTransport };
