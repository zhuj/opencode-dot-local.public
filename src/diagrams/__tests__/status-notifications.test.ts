import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  type ActionHandlerRegistration,
  ActionHandlerRegistry,
  GLSPActionDispatcher,
  initializeDiagramContainer,
  ModelInitializationConstraint,
  STANDALONE_MODULE_CONFIG,
  StatusAction,
  StatusOverlay,
  statusModule,
  TYPES,
} from "@eclipse-glsp/client";
import { Container } from "inversify";
import { statusNotificationsModule } from "../client/status-notifications.js";

class TestInitialization extends ModelInitializationConstraint {
  override isInitializedAfter(): boolean {
    return false;
  }
}

class TestDispatcher extends GLSPActionDispatcher {
  readonly diagnostics: unknown[][] = [];
  constructor(registry: ActionHandlerRegistry) {
    super();
    // Keep the real registration and dispatch machinery; these services do not render a browser canvas.
    const record = (...args: unknown[]) => {
      this.diagnostics.push(args);
    };
    Object.assign(this, {
      actionHandlerRegistry: registry,
      initializationConstraint: new TestInitialization(),
      initialized: Promise.resolve(),
      diagramLocker: { isAllowed: () => true },
      logger: { log() {}, info() {}, debug() {}, warn: record, error: record },
    });
  }
}

test("the supported GLSP module replacement removes the stock overlay and registers one status handler", () => {
  const reports: { message: string; severity: string }[] = [];
  const container = initializeDiagramContainer(
    new Container(),
    STANDALONE_MODULE_CONFIG,
    { remove: [statusModule] },
    statusNotificationsModule((message, severity) => {
      reports.push({ message, severity });
    }),
  );
  assert.equal(
    container.isBound(StatusOverlay),
    false,
    "The upper-left SDK overlay must not be instantiated.",
  );
  const registrations = container
    .getAll<ActionHandlerRegistration>(TYPES.ActionHandlerRegistration)
    .filter((registration) => registration.actionKind === StatusAction.KIND);
  assert.equal(registrations.length, 1);
  registrations[0]
    .factory()
    .handle(StatusAction.create("Source cannot be read.\nSOURCE_BUSY", { severity: "ERROR" }));
  assert.deepEqual(reports, [
    { message: "Source cannot be read.\nSOURCE_BUSY", severity: "ERROR" },
  ]);
});

test("loading and clear statuses are handled silently while server warnings and failures retain their messages", async () => {
  const reports: { message: string; severity: string }[] = [];
  const container = new Container();
  container.load(
    statusNotificationsModule((message, severity) => {
      reports.push({ message, severity });
    }),
  );
  const registry = new ActionHandlerRegistry(
    container.getAll<ActionHandlerRegistration>(TYPES.ActionHandlerRegistration),
    [],
  );
  const dispatcher = new TestDispatcher(registry);
  for (const action of [
    StatusAction.create("Model loading in progress"),
    StatusAction.create("Validate Model...", { severity: "INFO" }),
    StatusAction.create("", { severity: "NONE" }),
    StatusAction.create("Ready.", { severity: "OK" }),
    StatusAction.create(" \n ", { severity: "WARNING" }),
    StatusAction.create("Some source files are unavailable.", { severity: "WARNING" }),
    StatusAction.create("Failed to load.\nOriginal server detail.", { severity: "ERROR" }),
    StatusAction.create("The model cannot be opened.", { severity: "FATAL" }),
  ])
    await dispatcher.dispatch(action);
  assert.deepEqual(reports, [
    { message: "Some source files are unavailable.", severity: "WARNING" },
    { message: "Failed to load.\nOriginal server detail.", severity: "ERROR" },
    { message: "The model cannot be opened.", severity: "FATAL" },
  ]);
  assert.deepEqual(
    dispatcher.diagnostics,
    [],
    "Consumed statuses must not produce missing-handler diagnostics.",
  );
});
