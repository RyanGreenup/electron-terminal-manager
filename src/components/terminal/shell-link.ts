import type { TerminalSize } from "./terminal-types";

import type { ShellTransport } from "./shell-event";

/** The link between one terminal and one shell on the server. */
interface ShellLink {
  /** The shell ended. What was typed and not sent is dropped. */
  close: () => void;
  /** The shell is ready. Sends what was typed while it started. */
  open: (id: string) => void;
  resize: (size: TerminalSize) => void;
  send: (data: string) => void;
}

interface LinkState {
  busy: boolean;
  id?: string;
  input: string;
  size?: TerminalSize;
}

/**
 * Makes the link between one terminal and one shell.
 *
 * Each key press is a request, and two requests can arrive in the wrong
 * order. So one request is in flight at a time: what the user types during
 * it waits, and goes out together in the next one. The size works the same
 * way, and only the last size is sent.
 *
 * @param transport - Sends the input and the size to the server.
 * @returns The link.
 */
const createShellLink = (
  transport: Pick<ShellTransport, "resize" | "write">,
): ShellLink => {
  const state: LinkState = { busy: false, input: "" };

  /** Sends one request, if there is something to send. */
  const sendNext = async (): Promise<boolean> => {
    const { id, input, size } = state;
    if (id === undefined) {
      return false;
    }
    if (size) {
      delete state.size;
      await transport.resize(id, size);
      return true;
    }
    if (input !== "") {
      state.input = "";
      await transport.write(id, input);
      return true;
    }
    return false;
  };

  const pump = async (): Promise<void> => {
    if (await sendNext()) {
      await pump();
    }
  };

  /** Whether there is something to send to an open shell. */
  const pending = (): boolean =>
    state.id !== undefined && (state.size !== undefined || state.input !== "");

  const drain = async (): Promise<void> => {
    if (state.busy) {
      return;
    }
    state.busy = true;
    try {
      await pump();
    } catch {
      // The stream of the shell reports a lost server. Drop what is left.
      state.input = "";
    } finally {
      state.busy = false;
    }
    // Input can arrive after the last check of `pump` and before `busy`
    // is false. Its own flush saw a busy link, so it is sent from here.
    if (pending()) {
      await drain();
    }
  };

  /** Starts a drain. It handles its own errors, so nothing waits for it. */
  const flush = (): void => {
    // oxlint-disable-next-line typescript/no-floating-promises -- `drain` never rejects
    drain();
  };

  return {
    close: () => {
      delete state.id;
      delete state.size;
      state.input = "";
    },
    open: (id) => {
      state.id = id;
      flush();
    },
    resize: (size) => {
      state.size = size;
      flush();
    },
    send: (data) => {
      state.input += data;
      flush();
    },
  };
};

export { createShellLink };
export type { ShellLink };
