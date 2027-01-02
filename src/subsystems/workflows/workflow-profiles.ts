import type { McpServer, RegisteredTool } from "@modelcontextprotocol/server";
import { FrameworkError } from "../../lib/errors.ts";
import {
  createOwnerBoundResilientRuntime,
  createResilientRuntime,
} from "../../lib/resilient-runtime.ts";
import { createSourceAccess, type SourceAccess } from "../../lib/source-access/index.ts";
import { snapshotConfig } from "../../lib/source-access/types.ts";
import type { FrameworkConfig, ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
import { isProjectPath, storageSymlinkRoots } from "../../storage-paths.ts";
import { isSafeAvailable, isSafeObservationDefinition } from "../safe/registry.ts";
import { catalogExposes } from "./tool-catalog.ts";

export const WORKFLOW_PROFILES = ["ordinary-capture", "planning", "strict-read-only"] as const;

export type WorkflowProfile = (typeof WORKFLOW_PROFILES)[number];

export interface WorkflowHostContext {
  readonly profile?: WorkflowProfile;
  /** Trusted host requirement to refuse legacy fallback; not writer authority. */
  readonly bindingRequired?: true;
  /** Application root for resolving declared verification inputs and artifacts. */
  readonly projectRoot?: string;
  readonly config: FrameworkConfig;
  readonly reconciliation: "maintenance" | "projection" | "none" | "unknown";
}

export interface WorkflowOperation {
  readonly name: string;
  readonly readOnly: boolean;
  readonly available: boolean;
  readonly reason?: string;
}

const contexts = new WeakMap<ObjectFacade, WorkflowHostContext>();
const operations = new WeakMap<ObjectFacade, Map<string, WorkflowOperation>>();
const serverOperations = new WeakMap<object, Map<string, WorkflowOperation>>();
const serverProxies = new WeakMap<McpServer, WeakMap<ObjectFacade, McpServer>>();
const contextOwners = new WeakMap<ObjectFacade, ObjectFacade>();
const serverIdentities = new WeakMap<object, { readonly name: string; readonly version: string }>();

export function registerWorkflowServerInfo(
  server: McpServer,
  info: { readonly name: string; readonly version: string },
): void {
  serverIdentities.set(server.server, Object.freeze({ name: info.name, version: info.version }));
}

export function getWorkflowServerInfo(server: McpServer) {
  return serverIdentities.get(server.server);
}

export function getWorkflowContextOwner(facade: ObjectFacade): ObjectFacade {
  return contextOwners.get(facade) ?? facade;
}

/** Application guards retain the same host declaration and operation inventory. */
export function inheritWorkflowProfile(source: ObjectFacade, target: ObjectFacade): void {
  const owner = getWorkflowContextOwner(source);
  if (owner !== target) contextOwners.set(target, owner);
}

/** Unknown profiles fail before a host opens a source root, index, or model provider. */
export function parseWorkflowProfile(value: unknown): WorkflowProfile {
  if (typeof value === "string" && WORKFLOW_PROFILES.some((profile) => profile === value))
    return value as WorkflowProfile;
  throw new FrameworkError("UNSUPPORTED_PROFILE", "Unsupported workflow profile.", {
    requested: typeof value === "string" ? value : null,
    supported: [...WORKFLOW_PROFILES],
  });
}

/** Profiles affect this session only; selecting one never rewrites configuration. */
export function resolveWorkflowConfig(
  config: FrameworkConfig,
  requested: WorkflowProfile,
): FrameworkConfig {
  const profile = parseWorkflowProfile(requested);
  return snapshotConfig({
    ...config,
    writes: { ...config.writes, checksumGuard: true },
    ...(profile === "strict-read-only"
      ? {
          embeddings: { provider: "disabled" as const },
          sync: { ...config.sync, watch: false, rescanIntervalMs: 0 },
        }
      : {}),
  });
}

export function registerWorkflowHostContext(
  facade: ObjectFacade,
  context: WorkflowHostContext,
): void {
  if (context.profile !== undefined) parseWorkflowProfile(context.profile);
  const owner = getWorkflowContextOwner(facade);
  const { bindingRequired, ...host } = context;
  const requiresBinding = bindingRequired === true || contexts.get(owner)?.bindingRequired === true;
  contexts.set(
    owner,
    Object.freeze({
      ...host,
      config: snapshotConfig(host.config),
      ...(requiresBinding ? { bindingRequired: true } : {}),
    }),
  );
}

export function getWorkflowHostContext(facade: ObjectFacade): WorkflowHostContext | undefined {
  return contexts.get(getWorkflowContextOwner(facade));
}

export function getWorkflowProfile(facade: ObjectFacade): WorkflowProfile | undefined {
  return getWorkflowHostContext(facade)?.profile;
}

export function getWorkflowOperations(
  facade: ObjectFacade,
  server?: McpServer,
): readonly WorkflowOperation[] {
  const inventory =
    server === undefined
      ? operations.get(getWorkflowContextOwner(facade))
      : serverOperations.get(server.server);
  return [...(inventory?.values() ?? [])].sort((left, right) =>
    left.name.localeCompare(right.name),
  );
}

function blockedOperation(
  facade: ObjectFacade,
  name: string,
  readOnly: boolean,
): string | undefined {
  if (
    name.startsWith("safe_observation_") &&
    facade.definitions.some(isSafeObservationDefinition)
  ) {
    if (name === "safe_observation_update") return "Recorded SAFe measurements are append-only.";
    if (
      (name === "safe_observation_create" || name === "safe_observation_delete") &&
      (!facade.mutate || !isSafeAvailable(facade))
    )
      return "Changing SAFe observation records requires canonical sources and a guarded writer.";
  }
  if (getWorkflowProfile(facade) !== "strict-read-only") return undefined;
  if (!readOnly) return "The strict-read-only profile does not expose mutating operations.";
  if (name === "objects_relations")
    return "The source-only runtime has no optional relation-engine capability.";
  return undefined;
}

/**
 * Apply the application policy at registration, including tools added by the host.
 * Disabled SDK registrations preserve its return contract and cannot be called by name.
 */
export function workflowToolServer(server: McpServer, facade: ObjectFacade): McpServer {
  let facades = serverProxies.get(server);
  if (!facades) {
    facades = new WeakMap();
    serverProxies.set(server, facades);
  }
  const existing = facades.get(facade);
  if (existing) return existing;
  const registerTool = new Proxy(server.registerTool, {
    apply(target, _receiver, args) {
      const tool = Reflect.apply(target, server, args) as RegisteredTool;
      const name = String(args[0]);
      const readOnly = tool.annotations?.readOnlyHint === true;
      const reason =
        blockedOperation(facade, name, readOnly) ??
        (catalogExposes(server, name)
          ? undefined
          : "This operation is not exposed by the selected tool catalog.");
      if (reason !== undefined) tool.disable();
      const owner = getWorkflowContextOwner(facade);
      let inventory = operations.get(owner);
      if (!inventory) {
        inventory = new Map();
        operations.set(owner, inventory);
      }
      const operation: WorkflowOperation = {
        name,
        readOnly,
        get available() {
          return tool.enabled;
        },
        ...(reason === undefined ? {} : { reason }),
      };
      inventory.set(name, operation);
      let serverInventory = serverOperations.get(server.server);
      if (!serverInventory) {
        serverInventory = new Map();
        serverOperations.set(server.server, serverInventory);
      }
      serverInventory.set(name, operation);
      return tool;
    },
  });
  const proxy = new Proxy(server, {
    get(target, key) {
      if (key === "registerTool") return registerTool;
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  facades.set(facade, proxy);
  // A host can safely pass an already wrapped server to another application adapter.
  serverProxies.set(proxy, facades);
  return proxy;
}

export interface WorkflowRuntimeOptions {
  readonly profile: WorkflowProfile;
  readonly config: FrameworkConfig;
  readonly definitions: readonly ObjectDefinition[];
  /** Application-owned config keys carried through the strict schema verbatim. */
  readonly passthroughSections?: readonly string[];
}

/** A read-only profile deliberately never constructs the optional writer/index factory. */
export async function createWorkflowRuntime(
  options: WorkflowRuntimeOptions,
): Promise<SourceAccess> {
  return createProfileRuntime(options, false);
}

/** Internal staged writer composition; strict-read-only still has no writer factory. */
export function createOwnerBoundWorkflowRuntime(
  options: WorkflowRuntimeOptions,
): Promise<SourceAccess> {
  return createProfileRuntime(options, true);
}

async function createProfileRuntime(
  options: WorkflowRuntimeOptions,
  ownerBound: boolean,
): Promise<SourceAccess> {
  const profile = parseWorkflowProfile(options.profile);
  const projectRoot = process.cwd();
  const projectStorage = isProjectPath(projectRoot, options.config.root);
  const config = resolveWorkflowConfig(
    projectStorage
      ? {
          ...options.config,
          sync: {
            ...options.config.sync,
            allowedSymlinkRoots: storageSymlinkRoots(projectRoot),
          },
        }
      : options.config,
    profile,
  );
  const runtime =
    profile === "strict-read-only"
      ? await createSourceAccess({
          config,
          definitions: options.definitions,
          ...(options.passthroughSections === undefined
            ? {}
            : { passthroughSections: options.passthroughSections }),
        })
      : await (ownerBound ? createOwnerBoundResilientRuntime : createResilientRuntime)({
          config,
          definitions: options.definitions,
          ...(options.passthroughSections === undefined
            ? {}
            : { passthroughSections: options.passthroughSections }),
        });
  registerWorkflowHostContext(runtime, {
    profile,
    ...(ownerBound && profile !== "strict-read-only" ? { bindingRequired: true } : {}),
    config,
    projectRoot,
    reconciliation: profile === "strict-read-only" ? "none" : "projection",
  });
  if (profile === "strict-read-only") {
    const deny = async (): Promise<never> => {
      throw new FrameworkError("READ_ONLY", "The strict-read-only profile cannot persist changes.");
    };
    runtime.create = deny;
    runtime.update = deny;
    runtime.delete = deny;
    runtime.resync = deny;
    const search = runtime.search.bind(runtime);
    runtime.search = (request, signal, fields) => {
      if (request.mode !== undefined && request.mode !== "fulltext")
        return Promise.reject(
          new FrameworkError(
            "PROFILE_OPERATION_UNAVAILABLE",
            "The strict-read-only profile supports source full-text search only; semantic and hybrid modes are unavailable.",
          ),
        );
      return search(request, signal, fields);
    };
  }
  return runtime;
}
