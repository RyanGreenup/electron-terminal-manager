/**
 * A pretend shell for the terminal demos. It has no process behind it: it
 * edits one line, knows a few commands and gives back the bytes to write.
 * A real app sends the input to a pty and writes what the pty returns.
 */

/** A pretend shell. Each method returns the output to write. */
interface Shell {
  /** Takes what the user typed or pasted. */
  input: (data: string) => string;
  /** The banner, the window title and the first prompt. */
  start: () => string;
}

const ESC = "\u001B";
const RESET = `${ESC}[0m`;
const BOLD = `${ESC}[1m`;
const DIM = `${ESC}[2m`;
const RED = `${ESC}[31m`;
const GREEN = `${ESC}[32m`;
const BLUE = `${ESC}[34m`;
const CLEAR_SCREEN = `${ESC}[2J${ESC}[3J${ESC}[H`;
const NEW_LINE = "\r\n";
const PROMPT = `${BOLD}${GREEN}demo${RESET}:${BOLD}${BLUE}~${RESET}$ `;

const ENTER = "\r";
const BACKSPACE = "\u007F";
const INTERRUPT = "\u0003";
const FORM_FEED = "\f";

/** The first of the eight normal colours, and of the eight bright ones. */
const NORMAL = 30;
const BRIGHT = 90;
const COLOR_COUNT = 8;

/** One row of colour swatches, from the SGR code `first`. */
const swatches = (first: number): string =>
  Array.from(
    { length: COLOR_COUNT },
    (_, index) => `${ESC}[${String(first + index)}m\u2588\u2588\u2588${RESET}`,
  ).join(" ");

const HELP = [
  `${BOLD}Commands${RESET}`,
  "  help          show this list",
  "  echo <text>   print the text",
  "  date          print the time",
  "  colors        show the ANSI colours of the theme",
  "  title <text>  set the title in the header",
  "  clear         clear the screen",
].join(NEW_LINE);

const COMMANDS: Readonly<Record<string, (text: string) => string>> = {
  clear: () => CLEAR_SCREEN,
  colors: () => `${swatches(NORMAL)}${NEW_LINE}${swatches(BRIGHT)}${NEW_LINE}`,
  date: () => `${new Date().toString()}${NEW_LINE}`,
  echo: (text) => `${text}${NEW_LINE}`,
  help: () => `${HELP}${NEW_LINE}`,
  // OSC 2 sets the title. The terminal reports it, and the header shows it.
  title: (text) => `${ESC}]2;${text}\u0007`,
};

/** Runs one line and returns its output, without the next prompt. */
const run = (line: string): string => {
  const [name = "", ...rest] = line.trim().split(/\s+/u);
  if (name === "") {
    return "";
  }
  const command = COMMANDS[name];
  if (!command) {
    return `${RED}${name}: command not found${RESET}${NEW_LINE}`;
  }
  return command(rest.join(" "));
};

const createShell = (): Shell => {
  let line = "";

  /** Takes one character and returns what the screen must show for it. */
  const key = (character: string): string => {
    if (character === ENTER) {
      const output = run(line);
      line = "";
      return `${NEW_LINE}${output}${PROMPT}`;
    }
    if (character === BACKSPACE) {
      if (line === "") {
        return "";
      }
      line = line.slice(0, -1);
      // Back one cell, a space over the character, and back again
      return "\b \b";
    }
    if (character === INTERRUPT) {
      line = "";
      return `^C${NEW_LINE}${PROMPT}`;
    }
    if (character === FORM_FEED) {
      return `${CLEAR_SCREEN}${PROMPT}${line}`;
    }
    // Arrow keys and other escape sequences have no meaning here
    if (character < " ") {
      return "";
    }
    line += character;
    return character;
  };

  return {
    input: (data) => {
      // A whole escape sequence arrives as one chunk, so it is dropped whole
      if (data.startsWith(ESC)) {
        return "";
      }
      return Array.from(data, (character) => key(character)).join("");
    },
    start: () =>
      [
        `${ESC}]2;demo: ~\u0007`,
        `${DIM}A pretend shell. Type ${RESET}help${DIM} and press Enter.${RESET}`,
        NEW_LINE,
        PROMPT,
      ].join(""),
  };
};

export { createShell };
export type { Shell };
