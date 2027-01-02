import { describe, expect, test } from "bun:test";
import {
  editorRouteUrl,
  navigationSelection,
  readEditorRoute,
  rememberEditorRoute,
} from "../client/browser-navigation.js";

describe("browser navigation addresses", () => {
  test("round trips escaped models, views and node/edge occurrence selections", () => {
    const route = {
      modelId: "storage / #1",
      viewId: "detail & context",
      selection: ["node:a/b ?#", "edge:a:b"],
    };
    const url = editorRouteUrl("https://example.test/editor?theme=dark#canvas", route);
    expect(readEditorRoute(url)).toEqual({
      ...route,
      selection: navigationSelection(route.selection),
    });
    expect(url.searchParams.get("theme")).toBe("dark");
    expect(url.hash).toBe("#canvas");
  });

  test("normalizes duplicates and rejects non-occurrence selection keys", () => {
    expect(
      readEditorRoute(
        "https://example.test/?model=m&view=v&select=node:a&select=edge:b&select=node:a&select=node:&select=other:x",
      ).selection,
    ).toEqual(["edge:b", "node:a"]);
  });

  test("new-window view links clear the originating selection and retain the application path", () => {
    const url = editorRouteUrl(
      "https://example.test/editor/?model=old&view=old&select=node:old&theme=dark",
      { modelId: "other", viewId: "@all", selection: [] },
    );
    expect(url.pathname).toBe("/editor/");
    expect(url.searchParams.get("theme")).toBe("dark");
    expect(readEditorRoute(url)).toEqual({ modelId: "other", viewId: "@all", selection: [] });
  });

  test("explicit reference intent survives a new-window address and clears only when ordinary history is persisted", () => {
    const url = editorRouteUrl(
      "https://example.test/editor/?model=old&view=old&select=node:old&theme=dark",
      { modelId: "remote", viewId: "missing", selection: [], intent: "reference" },
    );
    expect(readEditorRoute(url)).toEqual({
      modelId: "remote",
      viewId: "missing",
      selection: [],
      intent: "reference",
    });
    const opened = editorRouteUrl(url, {
      modelId: "remote",
      viewId: "missing",
      selection: ["node:chosen"],
    });
    expect(opened.searchParams.has("intent")).toBe(false);
    expect(opened.searchParams.get("theme")).toBe("dark");
    expect(readEditorRoute(opened).selection).toEqual(["node:chosen"]);
    expect(readEditorRoute("https://example.test/?view=detail&intent=reference")).toEqual({
      modelId: undefined,
      viewId: "detail",
      selection: [],
      intent: "reference",
    });
    expect(readEditorRoute("https://example.test/?model=m&view=v&intent=unknown")).toEqual({
      modelId: "m",
      viewId: "v",
      selection: [],
    });
  });

  test("initial load replaces its entry; selection and views push; replay preserves Forward", () => {
    const entries = ["https://example.test/"];
    let position = 0;
    const browser = {
      location: {
        get href() {
          return entries[position];
        },
      },
      history: {
        state: { existingState: true },
        pushState(_state: unknown, _unused: string, url?: string | URL | null) {
          entries.splice(position + 1, entries.length, String(url));
          position++;
        },
        replaceState(_state: unknown, _unused: string, url?: string | URL | null) {
          entries[position] = String(url);
        },
      },
    };
    const start = { modelId: "m", viewId: "main", selection: [] };
    expect(rememberEditorRoute(browser, start, "replace")).toBe(true);
    const selected = { ...start, selection: ["node:a"] };
    rememberEditorRoute(browser, selected, "push");
    const detail = { ...start, viewId: "detail", selection: ["node:a-detail"] };
    rememberEditorRoute(browser, detail, "push");
    expect(entries).toHaveLength(3);
    position--;
    expect(readEditorRoute(browser.location.href)).toEqual(selected);
    expect(rememberEditorRoute(browser, selected, "replace")).toBe(false);
    expect(rememberEditorRoute(browser, selected, "push")).toBe(false);
    expect(entries).toHaveLength(3);
    position++;
    expect(readEditorRoute(browser.location.href)).toEqual(detail);
  });

  test("no-model locations remove stale model, view and selection parameters", () => {
    expect(
      editorRouteUrl("https://example.test/?model=m&view=v&select=node:a&theme=dark", {
        selection: [],
      }).href,
    ).toBe("https://example.test/?theme=dark");
  });
});
