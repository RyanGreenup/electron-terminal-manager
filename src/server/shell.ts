/**
 * Server functions that give the browser a shell of the machine that runs
 * the server. The system shell demo of the terminal uses them.
 *
 * SECURITY: whoever can reach the server gets a shell as the user that runs
 * it. So every function here is off unless the server was started with the
 * environment variable `SHELL_DEMO=1`. This holds in the dev server too:
 * there is no mode that turns the shell on by itself. Never set the variable
 * on a server that a network you do not trust can reach.
 *
 * `openShell` starts the shell and streams its output. `writeShell` and
 * `resizeShell` act on a running shell by its id, which is a random UUID
 * that only the reader of that stream knows. The shell stops when the
 * client stops reading the stream.
 */
"use server";

// A server function is async whatever its body does: the client calls it
// over the network.
// oxlint-disable require-await

import type { ShellEvent } from "../components/terminal/shell-event";

import {
  resizeSession,
  runShell,
  writeSession,
} from "./pty";
import process from "node:process";

/** The name of the environment variable that turns the shell on. */
const GUARD = "SHELL_DEMO";

const isEnabled = (): boolean => process.env[GUARD] === "1";

const assertEnabled = (): void => {
  if (!isEnabled()) {
    throw new Error(
      `The shell is off. Start the server with ${GUARD}=1 to turn it on.`,
    );
  }
};

/**
 * Says whether the server was started with the shell turned on.
 *
 * @returns `true` when `SHELL_DEMO=1` is set on the server.
 */
export async function shellEnabled(): Promise<boolean> {
  return isEnabled();
}

/**
 * Starts a shell.
 *
 * @param cols - The number of columns of the terminal.
 * @param rows - The number of rows of the terminal.
 * @returns The stream of the shell. Stop reading it to stop the shell.
 */
export async function openShell(
  cols: number,
  rows: number,
): Promise<AsyncIterable<ShellEvent>> {
  assertEnabled();
  return runShell(cols, rows);
}

/**
 * Sends what the user typed to a shell. Does nothing for an id that has
 * ended.
 *
 * @param id - The id from the `open` message of the stream.
 * @param data - What the user typed or pasted.
 */
export async function writeShell(id: string, data: string): Promise<void> {
  assertEnabled();
  writeSession(id, data);
}

/**
 * Tells a shell the new size of its terminal.
 *
 * @param id - The id from the `open` message of the stream.
 * @param cols - The number of columns.
 * @param rows - The number of rows.
 */
export async function resizeShell(
  id: string,
  cols: number,
  rows: number,
): Promise<void> {
  assertEnabled();
  resizeSession(id, { cols, rows });
}
