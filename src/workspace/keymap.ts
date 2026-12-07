/**
 * The keymap, as data. The shell's key listener, each terminal's key filter
 * and the key bar all read this list; nothing else names a key, so a
 * rebinding is a change here.
 *
 * Every chord has a modifier, because bare keys belong to the terminal.
 * `Mod` is Alt by default: macOS keeps Cmd for itself and Niri takes Super
 * on Linux. Set `localStorage["workspace.mod"]` to `Meta` or `Ctrl` to
 * change it. Chords match on the physical key (`KeyboardEvent.code`), since
 * Option+H on a Mac types a character, not "h".
 */
import type { CommandName, Commands } from "./store";

type Modifier = "Alt" | "Ctrl" | "Meta" | "Shift";

interface Binding {
  /** Such as `Mod+Ctrl+H`. */
  chord: string;
  command: CommandName;
  args: readonly unknown[];
  /** What the key bar says for it. Bindings without one stay off the bar. */
  hint?: string;
}

interface Chord {
  alt: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  /** The `KeyboardEvent.code` of the key. */
  code: string;
}

const MODIFIERS: readonly Modifier[] = ["Alt", "Ctrl", "Meta", "Shift"];

const KEY_CODES: Record<string, string> = {
  "[": "BracketLeft",
  "]": "BracketRight",
  Down: "ArrowDown",
  Left: "ArrowLeft",
  Right: "ArrowRight",
  Up: "ArrowUp",
};

const range = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => index);

/** The bindings, with `Mod` still unresolved. The letters follow Niri's defaults. */
const BINDINGS: readonly Binding[] = [
  { args: [-1], chord: "Mod+H", command: "focusColumn", hint: "column" },
  { args: [1], chord: "Mod+L", command: "focusColumn", hint: "column" },
  { args: [-1], chord: "Mod+Left", command: "focusColumn" },
  { args: [1], chord: "Mod+Right", command: "focusColumn" },
  { args: [-1], chord: "Mod+I", command: "focusWorkspace", hint: "workspace" },
  { args: [1], chord: "Mod+U", command: "focusWorkspace", hint: "workspace" },
  { args: [-1], chord: "Mod+Up", command: "focusWorkspace" },
  { args: [1], chord: "Mod+Down", command: "focusWorkspace" },
  { args: ["up"], chord: "Mod+K", command: "focusPaneOrWorkspace", hint: "pane" },
  { args: ["down"], chord: "Mod+J", command: "focusPaneOrWorkspace", hint: "pane" },
  { args: ["left"], chord: "Mod+Shift+H", command: "focusPane" },
  { args: ["right"], chord: "Mod+Shift+L", command: "focusPane" },
  ...range(9).map((index): Binding => ({
    args: [index],
    chord: `Mod+${String(index + 1)}`,
    command: "jumpTo",
  })),
  { args: ["terminal"], chord: "Mod+T", command: "openPane", hint: "terminal" },
  { args: ["browser"], chord: "Mod+W", command: "openPane", hint: "web view" },
  {
    args: ["column"],
    chord: "Mod+V",
    command: "splitFocused",
    hint: "split down",
  },
  {
    args: ["row"],
    chord: "Mod+B",
    command: "splitFocused",
    hint: "split right",
  },
  { args: ["terminal"], chord: "Mod+Shift+T", command: "newTab", hint: "tab" },
  { args: [-1], chord: "Mod+[", command: "focusTab" },
  { args: [1], chord: "Mod+]", command: "focusTab" },
  { args: [], chord: "Mod+R", command: "cycleWidth", hint: "width" },
  { args: [-1], chord: "Mod+Ctrl+H", command: "moveColumn", hint: "move" },
  { args: [1], chord: "Mod+Ctrl+L", command: "moveColumn", hint: "move" },
  { args: [], chord: "Mod+Q", command: "closeFocused", hint: "close" },
  { args: [], chord: "Mod+N", command: "addWorkspace" },
];

const isModifier = (token: string): token is Modifier =>
  (MODIFIERS as readonly string[]).includes(token);

/** The modifier that `Mod` stands for, from the saved setting. */
const modKey = (): Modifier => {
  const saved = globalThis.localStorage?.getItem("workspace.mod") ?? "";
  return isModifier(saved) && saved !== "Shift" ? saved : "Alt";
};

/** The `KeyboardEvent.code` of a key name in a chord. */
const codeOf = (key: string): string => {
  if (/^[A-Z]$/u.test(key)) {
    return `Key${key}`;
  }
  if (/^\d$/u.test(key)) {
    return `Digit${key}`;
  }
  return KEY_CODES[key] ?? key;
};

const parseChord = (chord: string, mod: Modifier): Chord => {
  const tokens = chord
    .split("+")
    .map((token) => (token === "Mod" ? mod : token));
  const key = tokens.at(-1) ?? "";
  const has = (modifier: Modifier): boolean =>
    tokens.slice(0, -1).includes(modifier);
  return {
    alt: has("Alt"),
    code: codeOf(key),
    ctrl: has("Ctrl"),
    meta: has("Meta"),
    shift: has("Shift"),
  };
};

interface Keymap {
  bindings: readonly Binding[];
  mod: Modifier;
  /** The binding a key press stands for, if any. */
  match: (event: KeyboardEvent) => Binding | undefined;
  /** Runs a binding's command. */
  run: (binding: Binding, commands: Commands) => void;
  /** How a chord reads on this platform, such as Opt-symbol plus "H" on a Mac. */
  label: (chord: string) => string;
}

const isMac = (): boolean =>
  /Mac|iPhone|iPad/u.test(globalThis.navigator?.platform ?? "");

const glyph = (codePoint: number): string => String.fromCodePoint(codePoint);

/** The macOS modifier symbols: option, control, command and shift. */
const MAC_LABELS: Record<string, string> = {
  Alt: glyph(0x23_25),
  Ctrl: glyph(0x23_03),
  Meta: glyph(0x23_18),
  Shift: glyph(0x21_e7),
};
const PC_LABELS: Record<string, string> = {
  Alt: "Alt",
  Ctrl: "Ctrl",
  Meta: "Super",
  Shift: "Shift",
};
/** The arrow keys, as arrow symbols. */
const KEY_LABELS: Record<string, string> = {
  Down: glyph(0x21_93),
  Left: glyph(0x21_90),
  Right: glyph(0x21_92),
  Up: glyph(0x21_91),
};

const createKeymap = (
  mod: Modifier = modKey(),
  bindings: readonly Binding[] = BINDINGS,
): Keymap => {
  const parsed = bindings.map(
    (binding) => [binding, parseChord(binding.chord, mod)] as const,
  );
  const labels = isMac() ? MAC_LABELS : PC_LABELS;
  return {
    bindings,
    label: (chord) =>
      chord
        .split("+")
        .map((token) => (token === "Mod" ? mod : token))
        .map((token) => labels[token] ?? KEY_LABELS[token] ?? token)
        .join(isMac() ? "" : "+"),
    match: (event) =>
      parsed.find(
        ([, chord]) =>
          event.code === chord.code &&
          event.altKey === chord.alt &&
          event.ctrlKey === chord.ctrl &&
          event.metaKey === chord.meta &&
          event.shiftKey === chord.shift,
      )?.[0],
    mod,
    run: (binding, commands) => {
      // The keymap is data, so its arguments are checked by the tests, not the types
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      (commands[binding.command] as (...args: readonly unknown[]) => void)(
        ...binding.args,
      );
    },
  };
};

export { BINDINGS, createKeymap, parseChord };
export type { Binding, Keymap, Modifier };
