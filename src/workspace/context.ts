import { createContext } from "solid-js";

import type { Keymap } from "./keymap";
import type { Layout } from "./layout";
import type { Commands } from "./store";

/** What every part of the workspace reads: the layout, the commands and the keymap. */
interface WorkspaceContextValue {
  commands: Commands;
  keymap: Keymap;
  layout: Layout;
}

const WorkspaceContext = createContext<WorkspaceContextValue>();

export { WorkspaceContext };
export type { WorkspaceContextValue };
