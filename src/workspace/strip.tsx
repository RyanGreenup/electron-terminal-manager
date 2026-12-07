/**
 * One workspace's strip: the columns, their split trees and the pane frames.
 */
import type { Component } from "solid-js";

import { dynamic } from "@solidjs/web";
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/solid/scroll-area";
import { Tabs, TabsList, TabsTab } from "@ui-sdk/solid/tabs";
import {
  For,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  onSettled,
  useContext,
} from "solid-js";

import type {
  Column,
  LayoutNode,
  Leaf,
  Pane,
  Split,
  Workspace,
} from "./layout";

import { WorkspaceContext } from "./context";
import { FILL, focusedLeafOf, isLeaf } from "./layout";
import { EmptySlotBody, paneRegistry } from "./panes";

/** How far inside the strip a revealed column's edge sits. */
const REVEAL_MARGIN = 12;

const prefersReducedMotion = (): boolean =>
  globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * Scrolls the strip only as far as it takes to show a column: not at all
 * when it is in view, else until the cut-off edge sits 12px inside. A
 * column wider than the strip aligns its left edge.
 */
const reveal = (strip: HTMLElement, index: number): void => {
  const column = strip.querySelector<HTMLElement>(
    `[data-col-index="${String(index)}"]`,
  );
  if (!column) {
    return;
  }
  const left = column.offsetLeft;
  const width = column.offsetWidth;
  const { clientWidth, scrollLeft } = strip;
  let to: number | undefined;
  if (
    width + REVEAL_MARGIN * 2 > clientWidth ||
    left - REVEAL_MARGIN < scrollLeft
  ) {
    to = left - REVEAL_MARGIN;
  } else if (left + width + REVEAL_MARGIN > scrollLeft + clientWidth) {
    to = left + width + REVEAL_MARGIN - clientWidth;
  }
  if (to !== undefined && Math.abs(to - scrollLeft) > 1) {
    strip.scrollTo({
      behavior: prefersReducedMotion() ? "instant" : "smooth",
      left: to,
    });
  }
};

const Strip: Component<{
  workspace: Workspace;
  index: number;
  active: boolean;
}> = (props) => {
  const { commands } = useContext(WorkspaceContext);
  let viewport!: HTMLDivElement;
  // Changes that can move the focused column: focus, order, count and widths
  const shape = createMemo(() =>
    [
      props.workspace.focusedColumn,
      ...props.workspace.columns.map(
        (column) => `${column.id}:${String(column.width)}`,
      ),
    ].join(","),
  );
  createEffect(
    () => ({ index: props.workspace.focusedColumn, shape: shape() }),
    ({ index }) => {
      reveal(viewport, index);
    },
  );
  onSettled(() => {
    const onResize = (): void => {
      reveal(viewport, props.workspace.focusedColumn);
    };
    globalThis.addEventListener("resize", onResize);
    return () => {
      globalThis.removeEventListener("resize", onResize);
    };
  });
  return (
    <ScrollArea class="ws-strip-area" type="hover">
      <ScrollAreaViewport
        ref={viewport}
        class="ws-strip"
        role="group"
        aria-label={`Workspace ${String(props.index + 1)}: ${props.workspace.name}`}
      >
        <ScrollAreaContent class="ws-strip-content">
          <For
            each={props.workspace.columns}
            fallback={
              <section class="ws-col ws-col-empty" data-col-index="0">
                <EmptySlotBody
                  onTerminal={() => {
                    commands.jumpTo(props.index);
                    commands.openPane("terminal");
                  }}
                  onWebView={() => {
                    commands.jumpTo(props.index);
                    commands.openPane("browser");
                  }}
                />
              </section>
            }
          >
            {(column, index) => (
              <ColumnView
                column={column}
                index={index()}
                focused={index() === props.workspace.focusedColumn}
                active={props.active}
              />
            )}
          </For>
        </ScrollAreaContent>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar orientation="horizontal">
        <ScrollAreaThumb />
      </ScrollAreaScrollbar>
    </ScrollArea>
  );
};

const ColumnView: Component<{
  column: Column;
  index: number;
  focused: boolean;
  active: boolean;
}> = (props) => (
  <section
    class="ws-col"
    data-col-index={props.index}
    data-focused={props.focused ? "" : undefined}
    data-fill={props.column.width === FILL ? "" : undefined}
    style={
      props.column.width === FILL
        ? undefined
        : { "flex-basis": `${String(props.column.width)}px` }
    }
    aria-label={`Column ${String(props.index + 1)}`}
  >
    <SplitView
      node={props.column.root}
      column={props.column}
      focused={props.focused && props.active}
    />
  </section>
);

const leafOf = (node: LayoutNode): Leaf | undefined =>
  isLeaf(node) ? node : undefined;
const splitOf = (node: LayoutNode): Split | undefined =>
  isLeaf(node) ? undefined : node;

/** A split as a flex row or column of its children, or a leaf as a pane frame. */
const SplitView: Component<{
  node: LayoutNode;
  column: Column;
  focused: boolean;
}> = (props) => (
  <Switch>
    <Match when={leafOf(props.node)}>
      {(leaf) => (
        <PaneFrame
          leaf={leaf()}
          focused={
            props.focused && focusedLeafOf(props.column)?.id === leaf().id
          }
        />
      )}
    </Match>
    <Match when={splitOf(props.node)}>
      {(split) => (
        <div class="ws-split" data-dir={split().dir}>
          <For each={split().children}>
            {(child, index) => (
              <div
                class="ws-split-cell"
                style={{ flex: `${String(split().sizes[index()] ?? 1)} 1 0` }}
              >
                <SplitView
                  node={child}
                  column={props.column}
                  focused={props.focused}
                />
              </div>
            )}
          </For>
        </div>
      )}
    </Match>
  </Switch>
);

/** A leaf: a title bar or a tab bar over its panes. Every tab stays mounted. */
const PaneFrame: Component<{ leaf: Leaf; focused: boolean }> = (props) => {
  const { commands } = useContext(WorkspaceContext);
  const active = (): Pane | undefined => props.leaf.tabs[props.leaf.activeTab];
  const focusThis = (): void => {
    commands.focusLeaf(props.leaf.id);
  };
  return (
    <div
      class="ws-pane"
      data-focused={props.focused ? "" : undefined}
      data-kind={active()?.kind}
      onPointerDown={focusThis}
      onFocusIn={focusThis}
    >
      <Show
        when={props.leaf.tabs.length > 1}
        fallback={
          <Show when={active()?.kind !== "empty"}>
            <div class="ws-pane-title">
              <span class="ws-pane-name">{active()?.title}</span>
              <span class="ws-pane-meta">
                {active() ? paneRegistry[active()!.kind].meta?.(active()!) : ""}
              </span>
            </div>
          </Show>
        }
      >
        <Tabs
          class="ws-tabs"
          value={active()?.id ?? null}
          onValueChange={(value) => {
            const tab = props.leaf.tabs.findIndex((pane) => pane.id === value);
            if (tab !== -1) {
              commands.selectTab(props.leaf.id, tab);
            }
          }}
        >
          <TabsList class="ws-tab-list" aria-label="Tabs">
            <For each={props.leaf.tabs}>
              {(pane) => (
                <TabsTab class="ws-tab" value={pane.id}>
                  {pane.title}
                </TabsTab>
              )}
            </For>
          </TabsList>
        </Tabs>
      </Show>
      <For each={props.leaf.tabs}>
        {(pane, index) => (
          <div
            class="ws-pane-body"
            data-pane-id={pane.id}
            tabindex="-1"
            hidden={index() !== props.leaf.activeTab}
          >
            <PaneHost
              pane={pane}
              focused={props.focused && index() === props.leaf.activeTab}
            />
          </div>
        )}
      </For>
    </div>
  );
};

/** Looks the pane's kind up in the registry and renders it. */
const PaneHost: Component<{ pane: Pane; focused: boolean }> = (props) => {
  const Body = dynamic(() => paneRegistry[props.pane.kind].component);
  return <Body pane={props.pane} focused={props.focused} />;
};

export { Strip };
