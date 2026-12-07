/**
 * The xterm.js theme, read from the design system.
 *
 * xterm.js paints from a JavaScript theme object, not from CSS. Each colour
 * here comes from a `--terminal-*` custom property, which `terminal.css`
 * points at a design-system token. The properties are read from the element
 * that has the terminal, so a caller can change one with a class such as
 * `[--terminal-red:var(--destructive)]`.
 */
import type { ITheme } from "@xterm/xterm";

/** The colour entries of an xterm.js theme. `extendedAnsi` is a list. */
type ThemeColor = Exclude<keyof ITheme, "extendedAnsi">;

/** Each theme entry and the custom property that supplies it. */
const TOKENS: readonly (readonly [ThemeColor, string])[] = [
  ["background", "--terminal-background"],
  ["foreground", "--terminal-foreground"],
  ["cursor", "--terminal-cursor"],
  ["cursorAccent", "--terminal-cursor-accent"],
  ["selectionBackground", "--terminal-selection"],
  ["selectionInactiveBackground", "--terminal-selection-inactive"],
  ["scrollbarSliderBackground", "--terminal-scrollbar"],
  ["scrollbarSliderHoverBackground", "--terminal-scrollbar-hover"],
  ["scrollbarSliderActiveBackground", "--terminal-scrollbar-active"],
  ["black", "--terminal-black"],
  ["red", "--terminal-red"],
  ["green", "--terminal-green"],
  ["yellow", "--terminal-yellow"],
  ["blue", "--terminal-blue"],
  ["magenta", "--terminal-magenta"],
  ["cyan", "--terminal-cyan"],
  ["white", "--terminal-white"],
  ["brightBlack", "--terminal-bright-black"],
  ["brightRed", "--terminal-bright-red"],
  ["brightGreen", "--terminal-bright-green"],
  ["brightYellow", "--terminal-bright-yellow"],
  ["brightBlue", "--terminal-bright-blue"],
  ["brightMagenta", "--terminal-bright-magenta"],
  ["brightCyan", "--terminal-bright-cyan"],
  ["brightWhite", "--terminal-bright-white"],
];

/** The formats that xterm.js parses with no canvas. */
const PLAIN_COLOR = /^(?:#[\da-f]{3,8}|rgba?\([\d\s,.]+\))$/iu;

/** A colour that no token has, to show that an assignment did nothing. */
const MARKER = "#010203";

/** The canvas is made once, on the first colour that needs it. */
const cache: { context?: CanvasRenderingContext2D | null } = {};

/** A one-pixel canvas. It is `null` where the browser gives no 2D context. */
const canvasContext = (): CanvasRenderingContext2D | null => {
  if (cache.context === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context) {
      // The pixel must hold the colour alone, not a blend with the last one.
      context.globalCompositeOperation = "copy";
    }
    cache.context = context;
  }
  return cache.context;
};

const HEX = 16;

const hex = (channel: number): string => channel.toString(HEX).padStart(2, "0");

/**
 * Converts a CSS colour to `#rrggbbaa`.
 *
 * The design tokens are `oklch()` and `color-mix()` values. xterm.js only
 * accepts those when they are opaque. The browser paints the colour on a
 * canvas, and the pixel gives the value.
 *
 * @param color - A CSS colour, with each `var()` already replaced.
 * @returns The hex colour, or `undefined` when the colour cannot be read.
 *   xterm.js then keeps its own default for that entry.
 */
const toHexColor = (color: string): string | undefined => {
  const value = color.trim();
  if (value === "") {
    return undefined;
  }
  if (PLAIN_COLOR.test(value)) {
    return value;
  }
  const canvas = canvasContext();
  if (!canvas) {
    return undefined;
  }
  // An invalid colour leaves `fillStyle` as it was. The marker shows that.
  canvas.fillStyle = MARKER;
  canvas.fillStyle = value;
  if (canvas.fillStyle === MARKER) {
    return undefined;
  }
  canvas.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = canvas.getImageData(
    0,
    0,
    1,
    1,
  ).data;
  return `#${hex(red)}${hex(green)}${hex(blue)}${hex(alpha)}`;
};

/**
 * Builds the xterm.js theme for a terminal.
 *
 * @param element - The element that holds the terminal. The `--terminal-*`
 *   properties are read from its computed style.
 * @param overrides - Entries from the caller. Each one replaces the entry
 *   from the design system.
 * @returns The theme to give to xterm.js.
 */
const resolveTheme = (element: HTMLElement, overrides?: ITheme): ITheme => {
  // A custom property computes to its tokens, so `light-dark()` would reach
  // the canvas as is, and a canvas cannot parse it. As the `color` of a
  // probe inside the terminal, the browser resolves it for the colour
  // scheme in effect there.
  const probe = document.createElement('span');
  probe.hidden = true;
  element.append(probe);
  const declared = getComputedStyle(element);
  const probed = getComputedStyle(probe);
  const theme: ITheme = {};
  for (const [key, property] of TOKENS) {
    // An unset property would leave the probe with the inherited colour
    const isSet = declared.getPropertyValue(property).trim() !== '';
    probe.style.color = `var(${property})`;
    const color = isSet ? toHexColor(probed.color) : undefined;
    if (color !== undefined) {
      theme[key] = color;
    }
  }
  probe.remove();
  return { ...theme, ...overrides };
};

export { resolveTheme, toHexColor };
