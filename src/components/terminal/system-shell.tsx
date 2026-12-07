/**
 * A shell of the machine that runs the server, in the terminal.
 *
 * The server functions of `src/server/shell.ts` reach the shell: one streams
 * the output, two more send the input and the size. They are off unless the
 * server was started with `SHELL_DEMO=1`, so this demo first asks the server
 * and shows how to turn the shell on when it is off.
 *
 * In the desktop app there is no server: the page loads from the disk. The
 * preload script gives it a bridge to the main process, which runs the shell
 * itself, and the shell is always on.
 */
import type { JSX } from '@solidjs/web';

import { invoke } from '@solidjs/web/server-functions';
import { Match, Switch, createSignal, onSettled } from 'solid-js';

import type { ShellTransport } from './shell-event';

import { createIpcTransport } from './ipc-transport';
import { shellBridge } from './shell-bridge';

import { openShell, resizeShell, shellEnabled, writeShell } from '../../server/shell';
import { TerminalShell } from './terminal-shell';

/** Whether the server allows the shell: not known yet, yes or no. */
type Availability = 'checking' | 'off' | 'on';

const SCROLLBACK = 5000;

/**
 * Reaches the shell through the server functions. Aborting the signal ends
 * the request of `openShell`, and the server then stops the shell.
 */
const SERVER_TRANSPORT: ShellTransport = {
  open: (size, signal) => invoke(openShell, { signal }, size.cols, size.rows),
  resize: async (id, size) => {
    await resizeShell(id, size.cols, size.rows);
  },
  write: writeShell,
};

/** Says why there is no shell, and how to get one. */
const ShellOff = (): JSX.Element => (
  <div role="status" class="shell-off">
    <strong>The system shell is off</strong>
    <p>
      This demo opens a real shell on the machine that runs the server, as the user that runs it.
      It is opt-in: start the dev server with <code>SHELL_DEMO=1 pnpm dev</code> to turn it on. Do
      that only on a machine and a network that you trust.
    </p>
  </div>
);

/**
 * The system shell demo: the terminal when the server allows the shell, and
 * a notice when it does not, or when there is no server to ask.
 */
const SystemShell = (): JSX.Element => {
  const bridge = shellBridge();
  const transport = bridge ? createIpcTransport(bridge) : SERVER_TRANSPORT;
  const [availability, setAvailability] = createSignal<Availability>(bridge ? 'on' : 'checking');

  onSettled(() => {
    if (bridge) {
      return;
    }
    shellEnabled().then(
      (enabled) => {
        setAvailability(enabled ? 'on' : 'off');
      },
      () => {
        // A static build has no server functions, so it has no shell
        setAvailability('off');
      },
    );
  });

  return (
    <Switch>
      <Match when={availability() === 'on'}>
        <TerminalShell
          contentStyle={{ height: '18rem' }}
          options={{ scrollback: SCROLLBACK }}
          transport={transport}
        />
      </Match>
      <Match when={availability() === 'off'}>
        <ShellOff />
      </Match>
    </Switch>
  );
};

export { SystemShell };
