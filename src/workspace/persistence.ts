/**
 * Saves the layout and restores it on the next start. The store is saved
 * whole, as JSON in localStorage, a moment after the last change and when
 * the window closes. localStorage works in the browser and the desktop app
 * alike, and it writes synchronously, so the save on close completes.
 *
 * Shells are not saved. A restored terminal pane starts a new shell in the
 * directory its last one was in, which the pane keeps in `props.cwd`.
 */
import type { Layout } from "./layout";

const STORAGE_KEY = "workspace.layout.v1";
const SAVE_DELAY_MS = 400;

/** Whether a parsed value has the shape of a layout, enough to render it. */
const isLayout = (value: unknown): value is Layout => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { activeWorkspace, workspaces } = value as Partial<Layout>;
  return (
    typeof activeWorkspace === "number" &&
    Array.isArray(workspaces) &&
    workspaces.length > 0 &&
    workspaces.every(
      (workspace) =>
        Array.isArray(workspace.columns) &&
        typeof workspace.focusedColumn === "number",
    )
  );
};

/** The saved layout, or `undefined` when there is none or it cannot be read. */
const loadLayout = (): Layout | undefined => {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    const parsed: unknown = saved ? JSON.parse(saved) : undefined;
    return isLayout(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Saves the layout a moment after the last change, and at once when the
 * window closes. Call `schedule` after each change.
 *
 * @param snapshot - Gives a plain copy of the layout.
 * @returns `schedule`, and `stop` to save now and stop listening.
 */
const createSaver = (
  snapshot: () => Layout,
): { schedule: () => void; stop: () => void } => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = (): void => {
    clearTimeout(timer);
    timer = undefined;
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(snapshot()));
    } catch (error) {
      console.error("Could not save the layout", error);
    }
  };
  const onUnload = (): void => {
    if (timer !== undefined) {
      save();
    }
  };
  globalThis.addEventListener("beforeunload", onUnload);
  return {
    schedule: () => {
      clearTimeout(timer);
      timer = setTimeout(save, SAVE_DELAY_MS);
    },
    stop: () => {
      globalThis.removeEventListener("beforeunload", onUnload);
      onUnload();
    },
  };
};

export { createSaver, loadLayout };
