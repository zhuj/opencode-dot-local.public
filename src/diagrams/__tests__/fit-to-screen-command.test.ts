import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  type CommandExecutionContext,
  FitToScreenAction,
  FitToScreenCommand,
  GGraph,
  GNode,
  TYPES,
  viewportFeature,
} from "@eclipse-glsp/client";
import { Container } from "inversify";
import { WorkspaceFitToScreenCommand } from "../client/fit-to-screen-command.js";

function fixture(width: number, height: number) {
  const container = new Container();
  const action = FitToScreenAction.create(["node"], { padding: 52, maxZoom: 1, animate: false });
  container.bind(TYPES.Action).toConstantValue(action);
  container.bind(TYPES.ViewerOptions).toConstantValue({ zoomLimits: { min: 0.0001, max: 20 } });
  container.bind(FitToScreenCommand).to(WorkspaceFitToScreenCommand);
  const graph = Object.assign(new GGraph(), {
    id: "graph",
    features: new Set([viewportFeature]),
    zoom: 0.7,
    scroll: { x: 120, y: 240 },
    canvasBounds: { x: 10, y: 20, width, height },
  });
  graph.add(
    Object.assign(new GNode(), {
      id: "node",
      position: { x: 100, y: 80 },
      size: { width: 240, height: 100 },
    }),
  );
  return {
    container,
    graph,
    action,
    context: { root: graph } as unknown as CommandExecutionContext,
  };
}

test("fit preserves the current viewport while the canvas has zero or nonfinite dimensions", () => {
  for (const [width, height] of [
    [0, 600],
    [800, 0],
    [0, 0],
    [Number.NaN, 600],
    [800, Infinity],
  ]) {
    const { container, graph, context } = fixture(width, height);
    const command = container.get<WorkspaceFitToScreenCommand>(FitToScreenCommand);
    assert(command instanceof WorkspaceFitToScreenCommand);
    command.execute(context);
    assert.equal(command.newViewport, undefined);
    assert.equal(graph.zoom, 0.7);
    assert.deepEqual(graph.scroll, { x: 120, y: 240 });
  }
});

test("fit works after a temporarily hidden canvas is measured and preserves normal fit behavior", () => {
  const { container, graph, context, action } = fixture(0, 0);
  container.get(FitToScreenCommand).execute(context);
  graph.canvasBounds = { x: 10, y: 20, width: 318, height: 637 };
  const bounds = { x: 100, y: 80, width: 240, height: 100 };
  const expected = new FitToScreenCommand(action).getNewViewport(bounds, graph);
  const command = container.get<WorkspaceFitToScreenCommand>(FitToScreenCommand);
  command.execute(context);
  assert(expected);
  assert.deepEqual({ zoom: graph.zoom, scroll: graph.scroll }, expected);
  assert([graph.zoom, graph.scroll.x, graph.scroll.y].every(Number.isFinite));
  assert(graph.zoom > 0);
});

test("fit refuses nonfinite geometry instead of poisoning every later SVG viewport transform", () => {
  const { container, graph } = fixture(800, 600);
  const command = container.get<WorkspaceFitToScreenCommand>(FitToScreenCommand);
  assert.equal(
    command.getNewViewport({ x: Number.NaN, y: 0, width: 100, height: 100 }, graph),
    undefined,
  );
  assert.equal(
    command.getNewViewport({ x: 0, y: 0, width: Infinity, height: 100 }, graph),
    undefined,
  );
});
