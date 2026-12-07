/**
 * A transport over the shell bridge of the desktop app. The main process
 * pushes the messages of a shell; this turns them into the stream that
 * `TerminalShell` reads.
 */
import type { ShellBridge } from './shell-bridge';
import type { ShellEvent, ShellTransport } from './shell-event';

type Resolve = (result: IteratorResult<ShellEvent, undefined>) => void;

const DONE: IteratorResult<ShellEvent, undefined> = { done: true, value: undefined };

/**
 * Makes a transport whose shells run in the main process of Electron.
 *
 * @param bridge - The bridge from the preload script.
 * @returns The transport.
 */
const createIpcTransport = (bridge: ShellBridge): ShellTransport => ({
  open: async (size, signal) => {
    const key = crypto.randomUUID();
    const queue: ShellEvent[] = [];
    const state: { ended: boolean; waiting?: Resolve } = { ended: false };

    const deliver = (): void => {
      const { waiting } = state;
      if (!waiting) {
        return;
      }
      const event = queue.shift();
      if (event) {
        delete state.waiting;
        waiting({ done: false, value: event });
      } else if (state.ended) {
        delete state.waiting;
        waiting(DONE);
      }
    };

    const end = (): void => {
      state.ended = true;
      unlisten();
      deliver();
    };

    // Listen first, so the first messages of the shell are not lost
    const unlisten = bridge.listen(key, (event) => {
      if (event === null) {
        end();
        return;
      }
      queue.push(event);
      deliver();
    });

    signal.addEventListener('abort', () => {
      bridge.close(key);
      end();
    });

    try {
      await bridge.open(key, size.cols, size.rows);
    } catch (error) {
      unlisten();
      throw error;
    }

    return {
      [Symbol.asyncIterator]: () => ({
        next: () =>
          new Promise<IteratorResult<ShellEvent, undefined>>((resolve) => {
            state.waiting = resolve;
            deliver();
          }),
        return: () => {
          bridge.close(key);
          end();
          return Promise.resolve(DONE);
        },
      }),
    };
  },
  resize: (id, size) => bridge.resize(id, size.cols, size.rows),
  write: (id, data) => bridge.write(id, data),
});

export { createIpcTransport };
