import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  GGraph,
  type SetViewportAction,
  TYPES,
  viewportFeature,
  ZoomMouseListener,
} from "@eclipse-glsp/client";
import { Container } from "inversify";
import { WorkspaceZoomMouseListener } from "../client/zoom-mouse-listener.js";

function fixture(zoom: number) {
  const container = new Container();
  container.bind(TYPES.ViewerOptions).toConstantValue({ zoomLimits: { min: 0.0001, max: 20 } });
  container.bind(ZoomMouseListener).to(WorkspaceZoomMouseListener).inSingletonScope();
  container.bind(TYPES.MouseListener).toService(ZoomMouseListener);
  const listener = container.get<WorkspaceZoomMouseListener>(TYPES.MouseListener);
  const graph = Object.assign(new GGraph(), {
    id: "graph",
    features: new Set([viewportFeature]),
    zoom,
    scroll: { x: 120, y: 240 },
    canvasBounds: { x: 50, y: 60, width: 800, height: 600 },
  });
  return { listener, graph };
}

const wheel = (deltaY: number, deltaMode = 0, altKey = false): WheelEvent =>
  ({
    clientX: 250,
    clientY: 360,
    deltaX: 17,
    deltaY,
    deltaMode,
    altKey,
    DOM_DELTA_PIXEL: 0,
    DOM_DELTA_LINE: 1,
    DOM_DELTA_PAGE: 2,
  }) as WheelEvent;

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} vs ${expected}`);

test("wheel continues below 0.0011, clamps to the exact minimum, and can zoom back in", () => {
  const { listener, graph } = fixture(0.0005);
  assert.ok(
    listener instanceof WorkspaceZoomMouseListener,
    "The MouseListener service resolves the custom implementation.",
  );
  const [action] = listener.wheel(graph, wheel(12)) as SetViewportAction[];
  assert.ok(action);
  assert.equal(action.newViewport.zoom, graph.zoom * Math.exp(-12 * 0.005));
  close(
    action.newViewport.scroll.x + 200 / action.newViewport.zoom,
    graph.scroll.x + 200 / graph.zoom,
  );
  close(
    action.newViewport.scroll.y + 300 / action.newViewport.zoom,
    graph.scroll.y + 300 / graph.zoom,
  );
  const [clamped] = listener.wheel(graph, wheel(1000)) as SetViewportAction[];
  assert.equal(clamped.newViewport.zoom, 0.0001);
  graph.zoom = 0.0001;
  assert.deepEqual(listener.wheel(graph, wheel(12)), []);
  const [inward] = listener.wheel(graph, wheel(-12)) as SetViewportAction[];
  assert.ok(inward.newViewport.zoom > graph.zoom);
});

test("wheel reaches the exact maximum and suppresses only unchanged zoom values", () => {
  const { listener, graph } = fixture(19.9995);
  const [clamped] = listener.wheel(graph, wheel(-12)) as SetViewportAction[];
  assert.equal(clamped.newViewport.zoom, 20);
  graph.zoom = 20;
  assert.deepEqual(listener.wheel(graph, wheel(-12)), []);
  assert.deepEqual(listener.wheel(graph, wheel(0)), []);
  const [inward] = listener.wheel(graph, wheel(12)) as SetViewportAction[];
  assert.ok(inward.newViewport.zoom < graph.zoom);
});

test("ordinary pixel, line, page and Alt-wheel gestures retain Sprotty viewport semantics", () => {
  const { listener, graph } = fixture(0.5);
  const original = Object.assign(new ZoomMouseListener(), {
    viewerOptions: { zoomLimits: { min: 0.0001, max: 20 } },
  });
  for (const event of [
    wheel(12),
    wheel(-12),
    wheel(1, 1),
    wheel(-1, 1),
    wheel(1, 2),
    wheel(-1, 2),
    wheel(12, 0, true),
  ]) {
    assert.deepEqual(listener.wheel(graph, event), original.wheel(graph, event));
  }
  const [scrolled] = listener.wheel(graph, wheel(12, 0, true)) as SetViewportAction[];
  assert.deepEqual(scrolled.newViewport, { zoom: 0.5, scroll: { x: 137, y: 252 } });
});
