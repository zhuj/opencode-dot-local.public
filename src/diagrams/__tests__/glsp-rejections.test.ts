import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  type Action,
  type ActionHandlerRegistration,
  ActionHandlerRegistry,
  DiagramLoader,
  GLSPActionDispatcher,
  ModelInitializationConstraint,
  RejectAction,
  RequestModelAction,
  SetModelAction,
  TYPES,
} from "@eclipse-glsp/client";
import { Container } from "inversify";
import {
  describeGlspRejection,
  GlspRequestError,
  glspRejectionModule,
  WorkspaceActionDispatcher,
  WorkspaceDiagramLoader,
} from "../client/glsp-rejections.js";
import { logClientError } from "../client/request-errors.js";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

class TestInitialization extends ModelInitializationConstraint {
  override isInitializedAfter(action: Action): boolean {
    return SetModelAction.is(action) && action.newRoot.type !== "NONE";
  }
}

class TestDispatcher extends WorkspaceActionDispatcher {
  constructor(registry: ActionHandlerRegistry, constraint: ModelInitializationConstraint) {
    super();
    // Exercise the SDK request/dispatch/response machinery with real registered
    // handlers; only browser rendering, locking, and logging services are inert.
    Object.assign(this, {
      actionHandlerRegistry: registry,
      initializationConstraint: constraint,
      initialized: Promise.resolve(),
      diagramLocker: { isAllowed: () => true },
      logger: { log() {}, info() {}, warn() {}, error() {} },
    });
  }
  get pending(): number {
    return this.requests.size;
  }
  get pendingTimers(): number {
    return this.timeouts.size;
  }
}

function fixture(configure: () => Promise<void> = async () => {}) {
  const orphaned: GlspRequestError[] = [],
    rendered: SetModelAction[] = [];
  const container = new Container();
  container.bind(GLSPActionDispatcher).toSelf();
  container.bind(DiagramLoader).toSelf();
  container.load(
    glspRejectionModule((error) => {
      orphaned.push(error);
    }),
  );
  const registry = new ActionHandlerRegistry(
    container.getAll<ActionHandlerRegistration>(TYPES.ActionHandlerRegistration),
    [],
  );
  const constraint = new TestInitialization(),
    dispatcher = new TestDispatcher(registry, constraint);
  const request = deferred<RequestModelAction>();
  registry.register(RequestModelAction.KIND, {
    handle(action) {
      assert.ok(RequestModelAction.is(action));
      request.resolve(action);
    },
  });
  registry.register(SetModelAction.KIND, {
    handle(action) {
      assert.ok(SetModelAction.is(action));
      rendered.push(action);
    },
  });
  const loader = new WorkspaceDiagramLoader();
  Object.assign(loader, {
    actionDispatcher: dispatcher,
    modelInitializationConstraint: constraint,
    lazyInjector: { getAll: () => [] },
    modelSource: { configure },
    options: {
      clientId: "test",
      sourceUri: "model",
      diagramType: "test",
      glspClientProvider: async () => ({ start: async () => {}, initializeResult: {} }),
    },
  });
  return { dispatcher, loader, request, orphaned, rendered };
}

async function captureErrors(task: (logs: unknown[][]) => Promise<void>): Promise<void> {
  const original = console.error,
    logs: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logs.push(args);
  };
  try {
    await task(logs);
  } finally {
    console.error = original;
  }
}

test("a rejected model load rejects its registered request promptly with the server reason and detail", async () => {
  await captureErrors(async (logs) => {
    const { dispatcher, loader, request, orphaned, rendered } = fixture();
    const loading = loader.load({
      enableNotifications: false,
      requestModelOptions: { viewId: "main" },
    });
    let rejected: GlspRequestError | undefined;
    const failure = assert.rejects(loading, (error: unknown) => {
      assert.ok(error instanceof GlspRequestError);
      rejected = error;
      assert.match(error.message, /Failed to load/);
      assert.match(error.message, /SOURCE_BUSY/);
      assert.match(error.message, /Background projection is busy/);
      return true;
    });
    const action = await request.promise;
    assert.equal(
      dispatcher.pending,
      1,
      "The loader must register a response promise before sending requestModel.",
    );
    await dispatcher.dispatch(
      RejectAction.create("Failed to load the diagram.", {
        responseId: action.requestId,
        detail: "DomainError [SOURCE_BUSY]: Background projection is busy.",
      }),
    );
    await failure;
    assert.equal(dispatcher.pending, 0);
    assert.equal(dispatcher.pendingTimers, 0);
    assert.deepEqual(orphaned, []);
    assert.deepEqual(rendered, []);
    assert.equal(logs.length, 1);
    assert.equal(logs[0][1], rejected);
    logClientError(rejected, "GLSP diagram load");
    assert.equal(logs.length, 1, "The outer load catch must not log the same Error twice.");
  });
});

test("a successful registered model response still executes its render handler exactly once", async () => {
  const { dispatcher, loader, request, rendered, orphaned } = fixture();
  const loading = loader.load({
    enableNotifications: false,
    requestModelOptions: { viewId: "main" },
  });
  const action = await request.promise;
  const response = SetModelAction.create(
    { id: "graph", type: "graph", children: [] },
    { responseId: action.requestId },
  );
  await dispatcher.dispatch(response);
  await loading;
  assert.equal(rendered.length, 1);
  assert.equal(
    rendered[0],
    response,
    "Keep the original packet identity used by geometry ordering.",
  );
  assert.deepEqual(orphaned, []);
  assert.equal(dispatcher.pending, 0);
});

test("late and unmatched rejections are handled without altering the rendered model or throwing a missing-handler error", async () => {
  const { dispatcher, loader, request, rendered, orphaned } = fixture();
  const loading = loader.load({ enableNotifications: false });
  const action = await request.promise;
  await dispatcher.dispatch(
    SetModelAction.create(
      { id: "graph", type: "graph", children: [] },
      { responseId: action.requestId },
    ),
  );
  await loading;
  await dispatcher.dispatch(
    RejectAction.create("Late failure.", {
      responseId: action.requestId,
      detail: "[SOURCE_BUSY] Please retry.",
    }),
  );
  await dispatcher.dispatch(
    RejectAction.create("Unmatched failure.", {
      responseId: "unknown",
      detail: "Original server detail.",
    }),
  );
  await dispatcher.dispatch(RejectAction.create("Unsolicited rejection."));
  assert.equal(rendered.length, 1);
  assert.equal(orphaned.length, 3);
  assert.equal(orphaned[0].responseId, action.requestId);
  assert.match(orphaned[0].message, /SOURCE_BUSY/);
  assert.match(orphaned[1].message, /Original server detail/);
  assert.equal(dispatcher.pending, 0);
});

test("cancelling a closed canvas settles pending requests and clears response timers before late rejection", async () => {
  const { dispatcher, request, orphaned } = fixture();
  const pending = dispatcher.requestUntil(
    RequestModelAction.create({ requestId: "closing" }),
    60_000,
    true,
  );
  const cancelled = new Error("The diagram canvas was closed.");
  const failure = assert.rejects(pending, (error: unknown) => error === cancelled);
  await request.promise;
  assert.equal(dispatcher.pendingTimers, 1);
  dispatcher.cancelPending(cancelled);
  await failure;
  assert.equal(dispatcher.pending, 0);
  assert.equal(dispatcher.pendingTimers, 0);
  await dispatcher.dispatch(
    RejectAction.create("Late server response.", {
      responseId: "closing",
      detail: "Server reason.",
    }),
  );
  assert.equal(orphaned.length, 1);
});

test("session configuration failure rejects loading before requestModel is sent", async () => {
  const configuration = deferred<void>(),
    began = deferred<void>();
  const { dispatcher, loader, rendered } = fixture(() => {
    began.resolve();
    return configuration.promise;
  });
  const failure = new Error("Client session initialization failed.");
  const loading = loader.load({ enableNotifications: false });
  const rejected = assert.rejects(loading, (error: unknown) => error === failure);
  await began.promise;
  assert.equal(dispatcher.pending, 0);
  configuration.reject(failure);
  await rejected;
  assert.equal(dispatcher.pending, 0);
  assert.deepEqual(rendered, []);
});

test("GLSP rejection formatting retains detail once", () => {
  assert.equal(
    describeGlspRejection({ message: "Failure: source busy", detail: "source busy" }),
    "Failure: source busy",
  );
  assert.equal(
    describeGlspRejection({ message: "source busy", detail: "Failure: source busy" }),
    "Failure: source busy",
  );
  assert.equal(
    describeGlspRejection({ message: "Failed.", detail: "SOURCE_BUSY" }),
    "Failed.\nSOURCE_BUSY",
  );
});
