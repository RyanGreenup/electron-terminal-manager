import type { JSX } from '@solidjs/web';

import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/solid/tooltip';

interface TerminalActionProps {
  children: JSX.Element;
  onClick: () => void;
  /** Shown on hover and focus. It also names the button, which has only an icon. */
  tooltip: string;
}

/**
 * A small, quiet, square icon button for `TerminalActions`: the trigger of a
 * ui-sdk tooltip. Give it `onClick` and read the controller with
 * `useTerminalContext` to act on the terminal.
 */
const TerminalAction = (props: TerminalActionProps): JSX.Element => (
  <Tooltip type="label">
    <TooltipTrigger
      data-terminal-action=""
      onClick={() => {
        props.onClick();
      }}
    >
      {props.children}
    </TooltipTrigger>
    <TooltipContent>{props.tooltip}</TooltipContent>
  </Tooltip>
);

export { TerminalAction };
export type { TerminalActionProps };
