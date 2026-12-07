/**
 * A terminal: styled parts around one xterm.js instance.
 *
 * - `Terminal` makes the controller with `useTerminal` and provides it to
 *   the parts.
 * - `TerminalRootProvider` takes a controller that the call site made. Use
 *   it when the code that writes the output is not a child of the terminal.
 * - `TerminalContent` is the element that xterm.js renders into.
 *
 * The parts are styled by `terminal.css` through their `data-slot`.
 */
import type { ComponentProps, JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

import { createContext, createEffect, createMemo, omit, untrack, useContext } from 'solid-js';

import type { TerminalApi, UseTerminalProps } from './terminal-types';

import { USE_TERMINAL_PROPS } from './terminal-types';
import { useTerminal } from './use-terminal';
import './terminal.css';

/**
 * The context holds an accessor, not the controller. A provider reads its
 * value once, so a new `value` prop on `TerminalRootProvider` would not
 * reach the parts through a plain object.
 */
const TerminalContext = createContext<Accessor<TerminalApi>>();

/**
 * Returns the controller of the nearest terminal.
 *
 * Reading state tracks the controller. A command goes to the controller that
 * the provider has when the command runs, read with `untrack`, because a
 * command can run in an effect.
 *
 * @returns The controller: state as signals, and commands.
 */
const useTerminalContext = (): TerminalApi => {
  const source = useContext(TerminalContext);
  const now = (): TerminalApi => untrack(source);
  return {
    attach: (element) => now().attach(element),
    blur: () => {
      now().blur();
    },
    clear: () => {
      now().clear();
    },
    cols: () => source().cols(),
    fitToElement: () => {
      now().fitToElement();
    },
    focus: () => {
      now().focus();
    },
    focused: () => source().focused(),
    paste: (data) => {
      now().paste(data);
    },
    reset: () => {
      now().reset();
    },
    rows: () => source().rows(),
    scrollToBottom: () => {
      now().scrollToBottom();
    },
    terminal: () => source().terminal(),
    title: () => source().title(),
    write: (data, onParsed) => {
      now().write(data, onParsed);
    },
    writeln: (data, onParsed) => {
      now().writeln(data, onParsed);
    },
  };
};

type SurfaceProps = Omit<ComponentProps<'section'>, keyof UseTerminalProps>;

interface TerminalRootProviderProps extends SurfaceProps {
  /** The controller, from `useTerminal`. */
  value: TerminalApi;
}

/** A terminal whose controller comes from `useTerminal`, through `value`. */
const TerminalRootProvider = (props: TerminalRootProviderProps): JSX.Element => {
  const rest = omit(props, 'value');
  const controller = createMemo(() => props.value);
  return (
    <TerminalContext value={controller}>
      <section
        data-focused={controller().focused() ? '' : undefined}
        data-slot="terminal"
        {...rest}
      />
    </TerminalContext>
  );
};

interface TerminalProps extends SurfaceProps, UseTerminalProps {}

const Terminal = (props: TerminalProps): JSX.Element => {
  const rest = omit(props, ...USE_TERMINAL_PROPS);
  const api = useTerminal(() => props);
  return <TerminalRootProvider value={api} {...rest} />;
};

/** A bar above the terminal, for the title and the actions. */
const TerminalHeader = (props: ComponentProps<'div'>): JSX.Element => (
  <div data-slot="terminal-header" {...props} />
);

/** Shows its children, or the title that the process set when it has none. */
const TerminalTitle = (props: ComponentProps<'div'>): JSX.Element => {
  const api = useTerminalContext();
  const rest = omit(props, 'children');
  return (
    <div data-slot="terminal-title" {...rest}>
      {props.children ?? api.title()}
    </div>
  );
};

/** Holds the buttons of the header, at its end. */
const TerminalActions = (props: ComponentProps<'div'>): JSX.Element => (
  <div data-slot="terminal-actions" {...props} />
);

type TerminalContentProps = Omit<ComponentProps<'div'>, 'children'>;

/**
 * The element that xterm.js renders into. With `fit` (the default), the
 * terminal fills this element, so give it a height.
 */
const TerminalContent = (props: TerminalContentProps): JSX.Element => {
  const source = useContext(TerminalContext);
  const rest = omit(props, 'ref');
  const refs: { element?: HTMLDivElement } = {};

  // The apply function runs after the element is in the document, which
  // xterm.js needs to measure it. `attach` returns the function that
  // disposes the terminal, so a new controller, or an unmount, disposes the
  // old one.
  createEffect(
    () => source(),
    (controller) => (refs.element ? controller.attach(refs.element) : undefined),
  );

  return (
    <div
      data-slot="terminal-content"
      ref={[
        (node: HTMLDivElement): void => {
          refs.element = node;
        },
        props.ref,
      ]}
      {...rest}
    />
  );
};

/** A bar below the terminal, for status text. */
const TerminalFooter = (props: ComponentProps<'div'>): JSX.Element => (
  <div data-slot="terminal-footer" {...props} />
);

export {
  Terminal,
  TerminalActions,
  TerminalContent,
  TerminalFooter,
  TerminalHeader,
  TerminalRootProvider,
  TerminalTitle,
  useTerminalContext,
};
export type { TerminalContentProps, TerminalProps, TerminalRootProviderProps };
