import { FrameworkError } from "./errors.ts";
import type { ObjectFramework } from "./framework.ts";
import { createSourceAccess, type SourceAccess } from "./source-access/index.ts";
import { snapshotConfig } from "./source-access/types.ts";
import type { FrameworkConfig, ObjectDefinition, ObjectFacade } from "./types.ts";
import type {
  LegacyVaultAdmission,
  MissingVaultAdmission,
  OwnerBoundVaultAdmission,
  VaultAdmission,
} from "./vault/owner-admission.ts";
import type { VaultOwnerBindingOptions } from "./vault/owner-binding.ts";

export interface ResilientRuntimeOptions {
  readonly config: FrameworkConfig;
  readonly definitions: readonly ObjectDefinition[];
  /** Trusted host/test seam for an optional writer-capable facade. */
  readonly factory?: (signal: AbortSignal) => Promise<ObjectFacade>;
  /** Application-owned config keys carried through the strict schema verbatim. */
  readonly passthroughSections?: readonly string[];
}

/** Creates read-only source access before asynchronously starting its optional projection. */
export async function createResilientRuntime(
  options: ResilientRuntimeOptions,
  legacyAdmission?: LegacyVaultAdmission | MissingVaultAdmission,
): Promise<SourceAccess> {
  const config = snapshotConfig(options.config);
  const definitions = snapshotDefinitions(options.definitions);
  const suppliedFactory = options.factory;
  const factory =
    suppliedFactory ??
    createProjectionFacade(
      config,
      definitions,
      options.passthroughSections,
      false,
      legacyAdmission,
    );
  return createSourceAccess({
    config,
    definitions,
    factory,
    nativeWriteReceipts: suppliedFactory === undefined,
    ...(options.passthroughSections === undefined
      ? {}
      : { passthroughSections: options.passthroughSections }),
  });
}

type RuntimeWitness = (route: VaultOwnerBindingOptions) => Promise<() => void>;
const witnessedAccess = new WeakMap<ObjectFacade, RuntimeWitness>();

/** Only the fixed projection factory below can witness a resilient facade. */
export async function createOwnerBoundResilientRuntime(
  options: Omit<ResilientRuntimeOptions, "factory">,
  admission?: OwnerBoundVaultAdmission,
): Promise<SourceAccess> {
  if (Object.hasOwn(options, "factory"))
    throw new FrameworkError("CONFIG", "Owner-bound runtime does not accept a facade factory.");
  const config = snapshotConfig(options.config);
  const definitions = snapshotDefinitions(options.definitions);
  const open = createProjectionFacade(
    config,
    definitions,
    options.passthroughSections,
    true,
    admission,
  );
  let writer: ObjectFramework | undefined;
  let closing = false;
  const access = await createSourceAccess({
    config,
    definitions,
    async factory(signal) {
      writer = await open(signal);
      return writer;
    },
    nativeWriteReceipts: true,
    ...(options.passthroughSections === undefined
      ? {}
      : { passthroughSections: options.passthroughSections }),
  });
  const close = access.close.bind(access);
  access.close = () => {
    closing = true;
    return close();
  };
  Object.freeze(access);
  witnessedAccess.set(access, async (route) => {
    const current = writer;
    if (!current)
      throw new FrameworkError(
        "VAULT_WRITER_UNVERIFIABLE",
        "The supplied native facade has no witnessed writer ready.",
      );
    const assertReady = () => {
      if (closing || writer !== current || access.readiness().state !== "ready")
        throw new FrameworkError(
          "VAULT_WRITER_UNVERIFIABLE",
          "The supplied native facade has no witnessed writer ready.",
        );
    };
    assertReady();
    // SourceAccess assigns its delegate during startup, not when its factory starts.
    await access.whenReady();
    assertReady();
    const { attestOwnerBoundFramework } = await import("./framework.ts");
    const verify = await attestOwnerBoundFramework(current, route);
    const witness = () => {
      assertReady();
      verify();
    };
    witness();
    return witness;
  });
  return access;
}

/** No structural unwrapping: only an exact core or the known sealed access above. */
export async function attestOwnerBoundFacade(
  facade: ObjectFacade,
  route: VaultOwnerBindingOptions,
): Promise<() => void> {
  const attest = witnessedAccess.get(facade);
  if (attest) return attest(route);
  const { attestOwnerBoundFramework } = await import("./framework.ts");
  return attestOwnerBoundFramework(facade, route);
}

function createProjectionFacade(
  config: FrameworkConfig,
  definitions: readonly ObjectDefinition[],
  passthroughSections?: readonly string[],
  ownerBound = false,
  admission?: VaultAdmission,
): (signal: AbortSignal) => Promise<ObjectFramework> {
  const projectionConfig = Object.freeze({
    ...config,
    sqlite: Object.freeze({ ...config.sqlite, busyTimeoutMs: 0 }),
  });
  return async (signal) => {
    signal.throwIfAborted();
    const { createFramework, createFrameworkWithAdmission, createOwnerBoundFramework } =
      await import("./framework.ts");
    signal.throwIfAborted();
    const frameworkOptions = {
      config: projectionConfig,
      definitions,
      ...(passthroughSections === undefined ? {} : { passthroughSections }),
      reconciliation: "projection" as const,
      waitForStartup: false,
    };
    const framework = ownerBound
      ? await createOwnerBoundFramework(
          frameworkOptions,
          admission?.kind === "owner-bound" ? admission : undefined,
        )
      : admission
        ? await createFrameworkWithAdmission(frameworkOptions, admission)
        : await createFramework(frameworkOptions);

    const closeOnAbort = () => {
      void framework.close().catch(() => undefined);
    };
    if (signal.aborted) {
      await framework.close();
      signal.throwIfAborted();
    }
    signal.addEventListener("abort", closeOnAbort, { once: true });
    try {
      if (ownerBound) await framework.waitForStartup();
      else await framework.waitForStartup().catch(() => undefined);
      signal.throwIfAborted();
      return framework;
    } catch (error) {
      await framework.close();
      throw error;
    } finally {
      signal.removeEventListener("abort", closeOnAbort);
    }
  };
}

function snapshotDefinitions(
  definitions: readonly ObjectDefinition[],
): readonly ObjectDefinition[] {
  return Object.freeze(
    definitions.map((definition) =>
      Object.freeze({
        ...definition,
        ...(definition.relations === undefined
          ? {}
          : {
              relations: Object.freeze(
                definition.relations.map((relation) => Object.freeze({ ...relation })),
              ),
            }),
      }),
    ),
  );
}
