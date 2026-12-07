/**
 * A terminal that runs a shell through a transport: the title the shell
 * sets, a restart button, and a footer with the state of the connection and
 * the size.
 */
import type { JSX } from '@solidjs/web';

import RotateCcwIcon from '@lucide/solid/icons/rotate-ccw';
import { Show, omit } from 'solid-js';

import type { TerminalRootProviderProps } from './terminal';
import type { ShellConnection, UseTerminalShellProps } from './use-terminal-shell';

import {
  TerminalActions,
  TerminalContent,
  TerminalFooter,
  TerminalHeader,
  TerminalRootProvider,
  TerminalTitle,
} from './terminal';
import { TerminalAction } from './terminal-action';
import { useTerminalShell } from './use-terminal-shell';

type StatusVariant = 'default' | 'destructive' | 'success' | 'warning';

const STATUS: Record<ShellConnection['state'], { text: string; variant: StatusVariant }> = {
  connecting: { text: 'connecting', variant: 'warning' },
  exited: { text: 'exited', variant: 'default' },
  failed: { text: 'failed', variant: 'destructive' },
  open: { text: 'connected', variant: 'success' },
};

/** The text beside the status: the shell, its exit code or the error. */
const detailOf = (connection: ShellConnection): string => {
  if (connection.state === 'open') {
    return connection.shell;
  }
  if (connection.state === 'exited') {
    return `code ${String(connection.code)}`;
  }
  return connection.state === 'failed' ? connection.message : '';
};

interface TerminalShellProps
  extends Omit<TerminalRootProviderProps, 'children' | 'value'>, UseTerminalShellProps {
  /** Style for the area of the terminal. Give it a height. */
  contentStyle?: JSX.CSSProperties;
  /** The title until the shell sets one. */
  fallbackTitle?: string;
}

const TerminalShell = (props: TerminalShellProps): JSX.Element => {
  const rest = omit(props, 'contentStyle', 'fallbackTitle', 'options', 'transport');
  const shell = useTerminalShell(() => ({
    ...(props.options ? { options: props.options } : {}),
    transport: props.transport,
  }));
  const status = (): { text: string; variant: StatusVariant } => STATUS[shell.connection().state];

  return (
    <TerminalRootProvider value={shell.terminal} {...rest}>
      <TerminalHeader>
        <TerminalTitle>{shell.terminal.title() || (props.fallbackTitle ?? 'shell')}</TerminalTitle>
        <TerminalActions>
          <TerminalAction onClick={shell.restart} tooltip="Restart the shell">
            <RotateCcwIcon />
          </TerminalAction>
        </TerminalActions>
      </TerminalHeader>
      <TerminalContent style={props.contentStyle} />
      <TerminalFooter>
        <span data-slot="terminal-status" data-variant={status().variant} aria-hidden="true" />
        <span>{status().text}</span>
        <Show when={detailOf(shell.connection())}>
          {(text) => <span data-truncate="">{text()}</span>}
        </Show>
        <span data-push="">
          {shell.terminal.cols()} x {shell.terminal.rows()}
        </span>
      </TerminalFooter>
    </TerminalRootProvider>
  );
};

export { TerminalShell };
export type { TerminalShellProps };
