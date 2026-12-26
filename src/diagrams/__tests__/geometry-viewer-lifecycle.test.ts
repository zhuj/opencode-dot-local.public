import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  GEdge,
  GGraph,
  type GModelElement,
  GNode,
  GPort,
  ModelRenderer,
  type ModelRendererFactory,
  type PatcherProvider,
  type RenderingContext,
} from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
import { GeometryModelViewer } from "../client/geometry-viewer.js";
import { GRAPH_DELTA_KIND, type GraphDelta } from "../graph-delta.js";

class ResizeWindow extends EventTarget {
  pageXOffset = 5;
  pageYOffset = 7;
  readonly listeners = new Set<EventListenerOrEventListenerObject>();
  readonly layoutListeners = new Set<EventListenerOrEventListenerObject>();
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (type === "resize" && listener) this.listeners.add(listener);
    if (type === "workspace-layout-change" && listener) this.layoutListeners.add(listener);
    super.addEventListener(type, listener, options);
  }
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void {
    if (type === "resize" && listener) this.listeners.delete(listener);
    if (type === "workspace-layout-change" && listener) this.layoutListeners.delete(listener);
    super.removeEventListener(type, listener, options);
  }
}

class Mount {
  readonly nodeType = 1;
  readonly tagName = "DIV";
  readonly classList = ["diagram-mount", "external-class"];
  readonly attributes: { nodeName: string; nodeValue: string }[] = [];
  readonly childNodes: Node[] = [];
  bounds = { left: 20, top: 30, width: 800, height: 600 };
  constructor(readonly id: string) {}
  getAttribute(name: string): string | null {
    return name === "class" ? this.classList.join(" ") : null;
  }
  getBoundingClientRect() {
    return this.bounds;
  }
}

class MountResizeObserver {
  readonly targets = new Set<Element>();
  disconnects = 0;
  constructor(private callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.targets.add(target);
  }
  disconnect() {
    this.disconnects++;
    this.targets.clear();
  }
  /** Deliberately allows late delivery after disconnect, as an already queued callback can do. */
  emit() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

function withEnvironment(
  run: (env: {
    window: ResizeWindow;
    document: { activeElement: unknown };
    mounts: Map<string, Mount>;
    shadow: Map<string, Mount>;
    observers: MountResizeObserver[];
  }) => void,
): void {
  const previous = ["window", "document", "ResizeObserver"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  const window = new ResizeWindow(),
    mounts = new Map<string, Mount>(),
    shadow = new Map<string, Mount>();
  const observers: MountResizeObserver[] = [];
  const document = {
    activeElement: undefined as unknown,
    getElementById: (id: string) =>
      id === "shadow-host"
        ? { shadowRoot: { getElementById: (key: string) => shadow.get(key) ?? null } }
        : (mounts.get(id) ?? null),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: class extends MountResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        observers.push(this);
      }
    },
  });
  try {
    run({ window, document, mounts, shadow, observers });
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

function viewerFixture(
  env: { document: { activeElement: unknown } },
  mount: Mount,
  shadowRoot?: string,
) {
  const patches: { before: VNode; after: VNode }[] = [],
    actions: unknown[] = [],
    errors: unknown[] = [];
  let focusCalls = 0,
    renders = 0;
  const elementRenders = new Map<string, number>();
  const argsSeen = new Map<string, unknown>();
  const registry = {
    get: () => ({
      render: (element: GModelElement, context: RenderingContext, args: unknown): VNode => {
        renders++;
        elementRenders.set(element.id, (elementRenders.get(element.id) ?? 0) + 1);
        argsSeen.set(element.id, args);
        const parent =
          element instanceof GGraph ||
          element instanceof GNode ||
          element instanceof GEdge ||
          element instanceof GPort
            ? element
            : undefined;
        return {
          sel: element instanceof GGraph ? "svg" : "g",
          key: element.id,
          data: {},
          elm: undefined,
          text: undefined,
          children: parent
            ? context.renderChildren(
                parent,
                element instanceof GGraph ? { edgeRouting: "scoped routing" } : undefined,
              )
            : [],
        };
      },
    }),
  } as unknown as ConstructorParameters<typeof ModelRenderer>[0];
  const factory: ModelRendererFactory = (target, postprocessors, args) =>
    new ModelRenderer(registry, target, postprocessors, args);
  const patcher = {
    patcher: (before: VNode, after: VNode): VNode => {
      assert.equal(before.elm, mount as unknown as Element);
      after.elm = mount as unknown as Element;
      const surface = {
        focus: () => {
          focusCalls++;
          env.document.activeElement = surface;
        },
      };
      (after.children![0] as VNode).elm = surface as unknown as Element;
      env.document.activeElement = undefined;
      patches.push({ before, after });
      return after;
    },
  };
  const viewer = new GeometryModelViewer(factory, patcher as unknown as PatcherProvider, []);
  Object.assign(viewer, {
    options: { baseDiv: mount.id, baseClass: "sprotty", shadowRoot },
    debugManager: { isDebugEnabled: false },
    geometryPainter: { paint: () => false, restore: () => undefined, capture: () => undefined },
    logger: {
      log: () => undefined,
      error: (...values: unknown[]) => {
        errors.push(values);
      },
    },
    actiondispatcher: {
      dispatch: (action: unknown) => {
        actions.push(action);
        return Promise.resolve();
      },
    },
  });
  const graph = Object.assign(new GGraph(), { id: "graph", type: "graph" });
  return {
    viewer,
    graph,
    patches,
    actions,
    errors,
    elementRenders,
    argsSeen,
    focusCalls: () => focusCalls,
    renders: () => renders,
  };
}

test("compact graph rendering retains unaffected VNodes and redraws changed endpoint edges and local selection", () =>
  withEnvironment((env) => {
    const mount = new Mount("compact");
    env.mounts.set(mount.id, mount);
    const { viewer, graph, patches, elementRenders, argsSeen } = viewerFixture(env, mount);
    const a = Object.assign(new GNode(), { id: "a", type: "node" }),
      b = Object.assign(new GNode(), { id: "b", type: "node" });
    const independent = Object.assign(new GNode(), { id: "independent", type: "node" });
    const edge = Object.assign(new GEdge(), {
      id: "edge",
      type: "edge",
      sourceId: a.id,
      targetId: b.id,
    });
    for (const child of [a, b, independent, edge]) graph.add(child);
    viewer.update(graph);
    assert.deepEqual(
      argsSeen.get("a"),
      { edgeRouting: "scoped routing", parentArgs: {} },
      "graph children receive the real scoped renderer arguments",
    );
    const first = (patches[0].after.children![0] as VNode).children as VNode[];
    const replacement = Object.assign(new GNode(), {
      id: "b",
      type: "node",
      position: { x: 40, y: 30 },
    });
    graph.remove(b);
    graph.add(replacement, 1);
    const delta: GraphDelta = {
      kind: GRAPH_DELTA_KIND,
      version: 1,
      baseId: graph.id,
      baseRevision: 0,
      root: { id: graph.id, type: graph.type },
      removed: [],
      changed: [{ index: 1, element: { id: "b", type: "node" } }],
    };
    viewer.update(graph, delta);
    const next = (patches[1].after.children![0] as VNode).children as VNode[];
    assert.equal(next[0], first[0]);
    assert.equal(next[2], first[2]);
    assert.notEqual(next[1], first[1]);
    assert.notEqual(next[3], first[3]);
    assert.equal(elementRenders.get("a"), 1);
    assert.equal(elementRenders.get("independent"), 1);
    assert.equal(elementRenders.get("b"), 2);
    assert.equal(elementRenders.get("edge"), 2);
    a.selected = true;
    const metadataOnly: GraphDelta = { ...delta, changed: [] };
    viewer.update(graph, metadataOnly);
    assert.equal(
      elementRenders.get("a"),
      2,
      "local selection invalidates a retained node even without a server replacement",
    );
    assert.equal(elementRenders.get("independent"), 1);
    a.selected = false;
    viewer.update(graph, { kind: "select" });
    assert.equal(elementRenders.get("a"), 3, "selection feedback redraws the affected node");
    assert.equal(
      elementRenders.get("independent"),
      1,
      "selection feedback does not rebuild unrelated graph children",
    );
    viewer.dispose();
  }));

test("viewer owns exactly one removable resize listener while preserving mount classes and normal-render focus", () =>
  withEnvironment((env) => {
    const mount = new Mount("diagram");
    env.mounts.set(mount.id, mount);
    const { viewer, graph, patches, actions, focusCalls, renders } = viewerFixture(env, mount);
    viewer.update(graph);
    assert.equal(env.window.listeners.size, 1);
    assert.equal(env.window.layoutListeners.size, 1);
    assert.equal(env.observers.length, 1);
    assert.deepEqual([...env.observers[0].targets], [mount]);
    assert.equal(
      patches[0].before.elm,
      mount as unknown as Element,
      "the first render is seeded from the actual placeholder",
    );
    assert.deepEqual(patches[0].after.data?.class, {
      "diagram-mount": true,
      "external-class": true,
      sprotty: true,
    });
    env.document.activeElement = (patches[0].after.children![0] as VNode).elm;
    viewer.update(graph);
    assert.equal(env.window.listeners.size, 1, "redraw must not add another listener");
    assert.equal(env.observers.length, 1, "redraw must not add another observer");
    assert.equal(focusCalls(), 1);
    assert.equal(env.document.activeElement, (patches[1].after.children![0] as VNode).elm);
    env.window.dispatchEvent(new Event("resize"));
    assert.deepEqual(actions, [
      {
        kind: "initializeCanvasBounds",
        newCanvasBounds: { x: 25, y: 37, width: 800, height: 600 },
      },
    ]);
    let restored = 0;
    Object.assign(viewer, {
      geometryPainter: {
        restore: () => {
          restored++;
        },
      },
    });
    viewer.dispose();
    viewer.dispose();
    assert.equal(restored, 1);
    assert.equal(env.window.listeners.size, 0);
    assert.equal(env.window.layoutListeners.size, 0);
    assert.equal(env.observers[0].disconnects, 1);
    assert.equal(env.observers[0].targets.size, 0);
    assert.equal(Reflect.get(viewer, "geometryPainter"), undefined);
    assert.equal(Object.hasOwn(viewer, "lastVDOM"), false);
    env.window.dispatchEvent(new Event("resize"));
    viewer.update(graph);
    assert.equal(actions.length, 1);
    assert.equal(renders(), 2, "late actions cannot remount a disposed view");
  }));

test("scoped child cache invalidates node/port presentation, child identity and unknown decorations", () =>
  withEnvironment((env) => {
    const mount = new Mount("presentation");
    env.mounts.set(mount.id, mount);
    const { viewer, graph, elementRenders } = viewerFixture(env, mount);
    const a = Object.assign(new GNode(), {
      id: "a",
      type: "node",
      args: { label: "before", representation: "structree", slotDisplay: "expanded" },
    });
    const b = Object.assign(new GNode(), { id: "b", type: "node" });
    const port = Object.assign(new GPort(), {
      id: "port",
      type: "port",
      args: { label: "old", tabLeader: "[]" },
    });
    graph.add(a);
    graph.add(b);
    a.add(port);
    viewer.update(graph);
    a.args.label = "after";
    viewer.update(graph, { kind: "feedback" });
    assert.equal(elementRenders.get("a"), 2);
    assert.equal(elementRenders.get("b"), 1);
    port.args.tabLeader = '[{"x":1,"y":2}]';
    viewer.update(graph, { kind: "feedback" });
    assert.equal(elementRenders.get("a"), 3);
    assert.equal(elementRenders.get("port"), 3);
    a.remove(port);
    a.add(Object.assign(new GPort(), { id: port.id, type: port.type, args: port.args }));
    viewer.update(graph, { kind: "feedback" });
    assert.equal(
      elementRenders.get("a"),
      4,
      "a replacement child invalidates even identical presentation",
    );
    a.add(Object.assign(new GNode(), { id: "marker", type: "unknown-decoration" }));
    viewer.update(graph, { kind: "feedback" });
    viewer.update(graph, { kind: "feedback" });
    assert.equal(
      elementRenders.get("a"),
      6,
      "unknown decoration descendants retain ordinary rendering",
    );
    assert.equal(elementRenders.get("b"), 1);
    graph.zoom = 2;
    viewer.update(graph, { kind: "select" });
    assert.equal(
      elementRenders.get("b"),
      2,
      "combined viewport and selection changes retain global geometry fallback",
    );
    Reflect.get(viewer, "debugManager").isDebugEnabled = true;
    viewer.update(graph, { kind: "debug" });
    viewer.update(graph, { kind: "debug" });
    assert.equal(
      elementRenders.get("b"),
      4,
      "debug decorators keep their ordinary complete rendering contract",
    );
    viewer.dispose();
  }));

test("missing placeholders register no listener, and shadow-root mounts resize and dispose normally", () =>
  withEnvironment((env) => {
    const mount = new Mount("inside-shadow");
    const { viewer, graph, actions, errors } = viewerFixture(env, mount, "shadow-host");
    viewer.update(graph);
    assert.equal(errors.length, 1);
    assert.equal(env.window.listeners.size, 0);
    assert.equal(env.window.layoutListeners.size, 0);
    assert.equal(env.observers.length, 0);
    env.shadow.set(mount.id, mount);
    viewer.update(graph);
    assert.equal(env.window.listeners.size, 1);
    assert.deepEqual([...env.observers[0].targets], [mount]);
    env.window.dispatchEvent(new Event("resize"));
    assert.equal(actions.length, 1, "resize must find the mount inside the configured shadow root");
    viewer.dispose();
    assert.equal(env.window.listeners.size, 0);
    assert.equal(env.window.layoutListeners.size, 0);
    assert.equal(env.observers[0].targets.size, 0);
  }));

test("opening and closing successive diagrams leaves no accumulated resize subscriptions or retained VDOM", () =>
  withEnvironment((env) => {
    for (let i = 0; i < 8; i++) {
      const mount = new Mount(`diagram-${i}`);
      env.mounts.set(mount.id, mount);
      const { viewer, graph } = viewerFixture(env, mount);
      viewer.update(graph);
      assert.equal(env.window.listeners.size, 1);
      viewer.dispose();
      env.mounts.delete(mount.id);
      assert.equal(env.window.listeners.size, 0);
      assert.equal(env.window.layoutListeners.size, 0);
      assert.equal(env.observers.filter((observer) => observer.targets.size).length, 0);
      assert.equal(Reflect.get(viewer, "lastVDOM"), undefined);
    }
  }));

test("element resize and shell movement update bounds once without changing the viewport", () =>
  withEnvironment((env) => {
    const mount = new Mount("resizing");
    env.mounts.set(mount.id, mount);
    const { viewer, graph, actions } = viewerFixture(env, mount);
    graph.zoom = 1.75;
    graph.scroll = { x: 40, y: -60 };
    viewer.update(graph);
    const observer = env.observers[0];
    mount.bounds = { left: 240, top: 95, width: 620, height: 450 };
    observer.emit();
    observer.emit();
    env.window.dispatchEvent(new Event("workspace-layout-change"));
    env.window.dispatchEvent(new Event("resize"));
    assert.deepEqual(
      actions,
      [
        {
          kind: "initializeCanvasBounds",
          newCanvasBounds: { x: 245, y: 102, width: 620, height: 450 },
        },
      ],
      "observer and shell notifications for the same bounds must not dispatch duplicate actions",
    );
    mount.bounds = { ...mount.bounds, left: 80, top: 45 };
    env.window.dispatchEvent(new Event("workspace-layout-change"));
    assert.deepEqual(
      actions[1],
      {
        kind: "initializeCanvasBounds",
        newCanvasBounds: { x: 85, y: 52, width: 620, height: 450 },
      },
      "moving an unchanged-size canvas also updates page coordinates",
    );
    assert.equal(graph.zoom, 1.75);
    assert.deepEqual(graph.scroll, { x: 40, y: -60 });
    viewer.dispose();
    observer.emit();
    env.window.dispatchEvent(new Event("workspace-layout-change"));
    assert.equal(actions.length, 2, "queued observer callbacks cannot revive a disposed viewer");
  }));

test("observes the actual mounted element after the first patch replaces its placeholder", () =>
  withEnvironment((env) => {
    const placeholder = new Mount("replaced"),
      mounted = new Mount(placeholder.id);
    env.mounts.set(placeholder.id, placeholder);
    const { viewer, graph } = viewerFixture(env, placeholder);
    const patch = Reflect.get(viewer, "patcher") as (before: VNode, after: VNode) => VNode;
    Object.assign(viewer, {
      patcher: (before: VNode, after: VNode) => {
        const result = patch(before, after);
        result.elm = mounted as unknown as Element;
        env.mounts.set(mounted.id, mounted);
        return result;
      },
    });
    viewer.update(graph);
    assert.deepEqual([...env.observers[0].targets], [mounted]);
    viewer.dispose();
    assert.equal(env.observers[0].targets.size, 0);
  }));

test("window and shell resize remain functional when ResizeObserver is unavailable", () =>
  withEnvironment((env) => {
    Reflect.deleteProperty(globalThis, "ResizeObserver");
    const mount = new Mount("fallback");
    env.mounts.set(mount.id, mount);
    const { viewer, graph, actions } = viewerFixture(env, mount);
    viewer.update(graph);
    env.window.dispatchEvent(new Event("workspace-layout-change"));
    assert.equal(actions.length, 1);
    assert.equal(env.observers.length, 0);
    mount.bounds.width = 640;
    env.window.dispatchEvent(new Event("resize"));
    assert.deepEqual(actions[1], {
      kind: "initializeCanvasBounds",
      newCanvasBounds: { x: 25, y: 37, width: 640, height: 600 },
    });
    viewer.dispose();
    assert.equal(env.window.listeners.size, 0);
    assert.equal(env.window.layoutListeners.size, 0);
  }));
