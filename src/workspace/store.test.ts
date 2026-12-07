import { flush } from "solid-js";
import { describe, expect, test, vi } from "vitest";

import type { Layout, Split } from "./layout";

import {
  FILL,
  focusedLeafOf,
  isLeaf,
  leavesOf,
  makePane,
  makeWorkspace,
} from "./layout";
import { createWorkspace } from "./store";

/** Three workspaces: four terminals, one terminal, none. */
const fixture = (): Layout => ({
  activeWorkspace: 0,
  workspaces: [
    makeWorkspace("dev", [
      makePane("terminal"),
      makePane("terminal"),
      makePane("terminal"),
      makePane("terminal"),
    ]),
    makeWorkspace("docs", [makePane("browser")]),
    makeWorkspace("comms"),
  ],
});

const setup = (initial = fixture()) => {
  const onClose = vi.fn();
  const store = createWorkspace(initial, { onClose });
  /** Runs commands, then applies them, as a store write lands on a microtask. */
  const act = (fn: () => void): void => {
    fn();
    flush();
  };
  const ws = () => store.layout.workspaces[store.layout.activeWorkspace]!;
  const column = () => ws().columns[ws().focusedColumn]!;
  return { ...store, act, column, onClose, ws };
};

describe("focusColumn", () => {
  test("moves right and left", () => {
    const { act, commands, ws } = setup();
    act(() => commands.focusColumn(1));
    expect(ws().focusedColumn).toBe(1);
    act(() => commands.focusColumn(-1));
    expect(ws().focusedColumn).toBe(0);
  });

  test("clamps at both ends without wrapping", () => {
    const { act, commands, ws } = setup();
    act(() => commands.focusColumn(-1));
    expect(ws().focusedColumn).toBe(0);
    act(() => commands.focusColumn(10));
    expect(ws().focusedColumn).toBe(3);
    act(() => commands.focusColumn(1));
    expect(ws().focusedColumn).toBe(3);
  });

  test("does nothing in a workspace with no columns", () => {
    const { act, commands, ws } = setup();
    act(() => commands.jumpTo(2));
    act(() => commands.focusColumn(1));
    expect(ws().focusedColumn).toBe(0);
  });
});

describe("focusWorkspace", () => {
  test("clamps at the top and bottom", () => {
    const { act, commands, layout } = setup();
    act(() => commands.focusWorkspace(-1));
    expect(layout.activeWorkspace).toBe(0);
    act(() => commands.focusWorkspace(5));
    expect(layout.activeWorkspace).toBe(2);
  });

  test("restores the focused column of the workspace it returns to", () => {
    const { act, commands, layout, ws } = setup();
    act(() => commands.focusColumn(2));
    act(() => commands.focusWorkspace(1));
    expect(layout.activeWorkspace).toBe(1);
    act(() => commands.focusWorkspace(-1));
    expect(ws().focusedColumn).toBe(2);
  });
});

describe("jumpTo", () => {
  test("shows a workspace and keeps its focused column", () => {
    const { act, commands, layout } = setup();
    act(() => commands.focusColumn(3));
    act(() => commands.jumpTo(1));
    act(() => commands.jumpTo(0));
    expect(layout.activeWorkspace).toBe(0);
    expect(layout.workspaces[0]!.focusedColumn).toBe(3);
  });

  test("focuses a column when given one, and clamps both", () => {
    const { act, commands, layout, ws } = setup();
    act(() => commands.jumpTo(0, 2));
    expect(ws().focusedColumn).toBe(2);
    act(() => commands.jumpTo(9, 9));
    expect(layout.activeWorkspace).toBe(2);
    act(() => commands.jumpTo(-3, -3));
    expect(layout.activeWorkspace).toBe(0);
    expect(ws().focusedColumn).toBe(0);
  });
});

describe("openPane", () => {
  test("adds a column right of the focused one and focuses it", () => {
    const { act, commands, ws } = setup();
    act(() => commands.focusColumn(1));
    act(() => commands.openPane("browser", { url: "https://example.com" }));
    expect(ws().columns).toHaveLength(5);
    expect(ws().focusedColumn).toBe(2);
    const opened = focusedLeafOf(ws().columns[2])!.tabs[0]!;
    expect(opened.kind).toBe("browser");
    expect(opened.title).toBe("Web view");
    expect(opened.props).toEqual({ url: "https://example.com" });
  });

  test("fills an empty workspace", () => {
    const { act, commands, ws } = setup();
    act(() => commands.jumpTo(2));
    act(() => commands.openPane("terminal"));
    expect(ws().columns).toHaveLength(1);
    expect(ws().focusedColumn).toBe(0);
  });
});

describe("splitFocused", () => {
  test("splits the focused leaf and focuses a new terminal after it", () => {
    const { act, column, commands } = setup();
    const before = column().focusedLeafId;
    act(() => commands.splitFocused("column"));
    const root = column().root as Split;
    expect(isLeaf(root)).toBe(false);
    expect(root.dir).toBe("column");
    expect(root.children.map((child) => child.id)[0]).toBe(before);
    expect(column().focusedLeafId).toBe(root.children[1]!.id);
    expect(focusedLeafOf(column())!.tabs[0]!.kind).toBe("terminal");
  });

  test("joins a split of the same direction instead of nesting", () => {
    const { act, column, commands } = setup();
    act(() => commands.splitFocused("row"));
    act(() => commands.splitFocused("row"));
    const root = column().root as Split;
    expect(root.children).toHaveLength(3);
    expect(root.sizes).toEqual([1, 1, 1]);
  });

  test("nests a split of the other direction", () => {
    const { act, column, commands } = setup();
    act(() => commands.splitFocused("column"));
    act(() => commands.splitFocused("row"));
    const root = column().root as Split;
    expect(root.children).toHaveLength(2);
    expect((root.children[1] as Split).dir).toBe("row");
    expect(leavesOf(root)).toHaveLength(3);
  });

  test("opens a terminal column in an empty workspace", () => {
    const { act, commands, ws } = setup();
    act(() => commands.jumpTo(2));
    act(() => commands.splitFocused("row"));
    expect(ws().columns).toHaveLength(1);
  });
});

describe("focusPane", () => {
  test("moves between stacked leaves and stops at the edges", () => {
    const { act, column, commands } = setup();
    const top = column().focusedLeafId;
    act(() => commands.splitFocused("column"));
    const bottom = column().focusedLeafId;
    act(() => commands.focusPane("down"));
    expect(column().focusedLeafId).toBe(bottom);
    act(() => commands.focusPane("up"));
    expect(column().focusedLeafId).toBe(top);
    act(() => commands.focusPane("up"));
    expect(column().focusedLeafId).toBe(top);
  });

  test("climbs out of a nested split along the axis", () => {
    const { act, column, commands } = setup();
    const top = column().focusedLeafId;
    act(() => commands.splitFocused("column"));
    act(() => commands.splitFocused("row"));
    // The focus is in the right half of the bottom row
    act(() => commands.focusPane("up"));
    expect(column().focusedLeafId).toBe(top);
    act(() => commands.focusPane("down"));
    // Entering the bottom row from above lands on its first leaf
    expect(column().focusedLeafId).toBe(leavesOf(column().root)[1]!.id);
  });

  test("ignores a direction with no split on its axis", () => {
    const { act, column, commands } = setup();
    act(() => commands.splitFocused("column"));
    const leaf = column().focusedLeafId;
    act(() => commands.focusPane("left"));
    expect(column().focusedLeafId).toBe(leaf);
  });
});

describe("focusPaneOrWorkspace", () => {
  test("moves between stacked panes first", () => {
    const { act, column, commands, layout } = setup();
    const top = column().focusedLeafId;
    act(() => commands.splitFocused("column"));
    act(() => commands.focusPaneOrWorkspace("up"));
    expect(column().focusedLeafId).toBe(top);
    expect(layout.activeWorkspace).toBe(0);
  });

  test("falls through to the next workspace at the edge of the column", () => {
    const { act, commands, layout } = setup();
    act(() => commands.focusPaneOrWorkspace("down"));
    expect(layout.activeWorkspace).toBe(1);
    act(() => commands.focusPaneOrWorkspace("up"));
    expect(layout.activeWorkspace).toBe(0);
    act(() => commands.focusPaneOrWorkspace("up"));
    expect(layout.activeWorkspace).toBe(0);
  });

  test("falls through from an empty workspace", () => {
    const { act, commands, layout } = setup();
    act(() => commands.jumpTo(2));
    act(() => commands.focusPaneOrWorkspace("up"));
    expect(layout.activeWorkspace).toBe(1);
  });
});

describe("closeFocused", () => {
  test("closes a tab and keeps the leaf", () => {
    const { act, column, commands, onClose } = setup();
    act(() => commands.newTab());
    expect(focusedLeafOf(column())!.tabs).toHaveLength(2);
    act(() => commands.closeFocused());
    expect(focusedLeafOf(column())!.tabs).toHaveLength(1);
    expect(focusedLeafOf(column())!.activeTab).toBe(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("collapses a split left with one child", () => {
    const { act, column, commands } = setup();
    const first = column().focusedLeafId;
    act(() => commands.splitFocused("column"));
    act(() => commands.closeFocused());
    expect(isLeaf(column().root)).toBe(true);
    expect(column().root.id).toBe(first);
    expect(column().focusedLeafId).toBe(first);
  });

  test("merges a lone child into a parent of the same direction", () => {
    const { act, column, commands } = setup();
    act(() => commands.splitFocused("row"));
    act(() => commands.splitFocused("column"));
    act(() => commands.splitFocused("row"));
    // row[ A, column[ B, row[ C, D ] ] ]: closing B leaves row[C, D] alone
    act(() => commands.focusPane("up"));
    act(() => commands.closeFocused());
    const root = column().root as Split;
    expect(root.dir).toBe("row");
    expect(root.children.every((child) => isLeaf(child))).toBe(true);
    expect(root.children).toHaveLength(3);
    expect(root.sizes.reduce((a, b) => a + b, 0)).toBeCloseTo(2);
  });

  test("removes a column when its last pane closes", () => {
    const { act, commands, onClose, ws } = setup();
    const ids = ws().columns.map((column) => column.id);
    act(() => commands.focusColumn(1));
    act(() => commands.closeFocused());
    expect(ws().columns.map((column) => column.id)).toEqual([
      ids[0],
      ids[2],
      ids[3],
    ]);
    // The right neighbour moves into the slot and takes the focus
    expect(ws().focusedColumn).toBe(1);
    expect(onClose).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "terminal" }),
    );
  });

  test("moves the focus left after closing the last column", () => {
    const { act, commands, ws } = setup();
    act(() => commands.focusColumn(3));
    act(() => commands.closeFocused());
    expect(ws().focusedColumn).toBe(2);
  });

  test("leaves an empty workspace with no columns", () => {
    const { act, commands, layout, ws } = setup();
    act(() => commands.jumpTo(1));
    act(() => commands.closeFocused());
    expect(ws().columns).toHaveLength(0);
    expect(ws().focusedColumn).toBe(0);
    expect(layout.workspaces).toHaveLength(3);
    act(() => commands.closeFocused());
    expect(ws().columns).toHaveLength(0);
  });
});

describe("cycleWidth", () => {
  test("steps through the presets and wraps", () => {
    const { act, column, commands } = setup();
    expect(column().width).toBe(600);
    const seen: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      act(() => commands.cycleWidth());
      seen.push(column().width);
    }
    expect(seen).toEqual([720, FILL, 420, 600]);
  });

  test("moves a width between presets to the next larger one", () => {
    const layout = fixture();
    layout.workspaces[0]!.columns[0]!.width = 500;
    const { act, column, commands } = setup(layout);
    act(() => commands.cycleWidth());
    expect(column().width).toBe(600);
  });
});

describe("moveColumn", () => {
  test("swaps with the neighbour and keeps the focus on the moved column", () => {
    const { act, column, commands, ws } = setup();
    const moved = column().id;
    act(() => commands.moveColumn(1));
    expect(ws().focusedColumn).toBe(1);
    expect(ws().columns[1]!.id).toBe(moved);
  });

  test("clamps at the ends", () => {
    const { act, column, commands, ws } = setup();
    const ids = ws().columns.map((each) => each.id);
    act(() => commands.moveColumn(-1));
    expect(ws().columns.map((each) => each.id)).toEqual(ids);
    expect(column().id).toBe(ids[0]);
  });
});

describe("tabs", () => {
  test("a new tab opens after the active one and becomes active", () => {
    const { act, column, commands } = setup();
    act(() => commands.newTab());
    act(() => commands.focusTab(-1));
    act(() => commands.newTab());
    const leaf = focusedLeafOf(column())!;
    expect(leaf.tabs).toHaveLength(3);
    expect(leaf.activeTab).toBe(1);
    act(() => commands.focusTab(5));
    expect(focusedLeafOf(column())!.activeTab).toBe(2);
  });

  test("selecting a tab focuses its leaf, column and workspace", () => {
    const { act, column, commands, layout } = setup();
    const leaf = column().focusedLeafId;
    act(() => commands.newTab());
    act(() => commands.jumpTo(1));
    act(() => commands.selectTab(leaf, 0));
    expect(layout.activeWorkspace).toBe(0);
    expect(focusedLeafOf(column())!.activeTab).toBe(0);
  });
});

describe("the rest", () => {
  test("replacePane turns an empty slot into a terminal, keeping its id", () => {
    const { act, commands, ws } = setup();
    act(() => commands.openPane("empty"));
    const slot = focusedLeafOf(ws().columns[1])!.tabs[0]!;
    act(() => commands.replacePane(slot.id, "terminal"));
    const pane = focusedLeafOf(ws().columns[1])!.tabs[0]!;
    expect(pane).toMatchObject({
      id: slot.id,
      kind: "terminal",
      title: "Terminal",
    });
  });

  test("addWorkspace adds one at the bottom and shows it", () => {
    const { act, commands, layout } = setup();
    act(() => commands.addWorkspace());
    expect(layout.workspaces).toHaveLength(4);
    expect(layout.activeWorkspace).toBe(3);
  });

  test("the snapshot is a plain copy", () => {
    const { snapshot } = setup();
    const copy = snapshot();
    expect(JSON.parse(JSON.stringify(copy))).toEqual(copy);
  });
});
