import type {
  AgentModelOption,
  AgentModelOptions,
  AgentModelVariantOptions,
  AgentSession,
} from "./contracts.js";

const MAX_PROFILES = 32;
const MAX_VARIANTS_PER_PROFILE = 32;
const MAX_CHOICES = 2048; // The ACP model and variant choice limit.

type Profile = Pick<AgentSession, "profileId" | "profileFingerprint">;
type CatalogOptions = Omit<AgentModelOptions, "variant" | "currentModelId">;
type CatalogVariant = Omit<AgentModelVariantOptions, "currentVariantId">;

interface ProfileCatalog {
  profile: Profile;
  observation: number;
  observedAt: number;
  options: CatalogOptions | null;
  defaults?: { modelId: string; variantId?: string };
  variants: Map<string, CatalogVariant | undefined>;
}

interface CatalogSnapshot {
  version: 1;
  profiles: Array<
    Omit<ProfileCatalog, "variants"> & { variants: [string, CatalogVariant | null][] }
  >;
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 512 && !value.includes("\0");
const optionalText = (value: unknown): value is string | undefined =>
  value === undefined || text(value);
const natural = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function parseChoices(input: unknown): AgentModelOption[] | undefined {
  if (!Array.isArray(input) || input.length > MAX_CHOICES) return undefined;
  const result: AgentModelOption[] = [],
    ids = new Set<string>();
  for (const choice of input) {
    if (!object(choice)) return undefined;
    const { id, name, group, description } = choice;
    if (
      !text(id) ||
      ids.has(id) ||
      !text(name) ||
      !optionalText(group) ||
      (description !== undefined &&
        (typeof description !== "string" ||
          description.length > 4096 ||
          description.includes("\0")))
    )
      return undefined;
    ids.add(id);
    result.push({
      id,
      name,
      ...(group === undefined ? {} : { group }),
      ...(description === undefined ? {} : { description }),
    });
  }
  return result;
}

function parseProfile(input: unknown): ProfileCatalog | undefined {
  if (!object(input)) return undefined;
  const { profile, observation, observedAt, defaults } = input;
  if (
    !object(profile) ||
    !text(profile.profileId) ||
    !optionalText(profile.profileFingerprint) ||
    !natural(observation) ||
    observation === Number.MAX_SAFE_INTEGER ||
    !natural(observedAt) ||
    !Array.isArray(input.variants) ||
    input.variants.length > MAX_VARIANTS_PER_PROFILE
  )
    return undefined;
  let initial: ProfileCatalog["defaults"];
  if (defaults !== undefined) {
    if (!object(defaults) || !text(defaults.modelId) || !optionalText(defaults.variantId))
      return undefined;
    initial = { modelId: defaults.modelId, variantId: defaults.variantId };
  }
  let options: CatalogOptions | null = null;
  if (input.options !== null) {
    if (!object(input.options)) return undefined;
    const { source, configId, models } = input.options;
    if (source !== "config-option" || !optionalText(configId)) return undefined;
    const choices = parseChoices(models);
    if (choices === undefined) return undefined;
    options = { source, configId, models: choices };
  } else if (input.variants.length !== 0) return undefined;

  const variants: ProfileCatalog["variants"] = new Map();
  for (const pair of input.variants) {
    if (!Array.isArray(pair) || pair.length !== 2 || !text(pair[0]) || variants.has(pair[0]))
      return undefined;
    const [modelId, variant] = pair;
    if (variant === null) variants.set(modelId, undefined);
    else {
      if (!object(variant) || !text(variant.name) || !text(variant.configId)) return undefined;
      const choices = parseChoices(variant.variants);
      if (choices === undefined) return undefined;
      variants.set(modelId, { configId: variant.configId, name: variant.name, variants: choices });
    }
  }
  return {
    profile: { profileId: profile.profileId, profileFingerprint: profile.profileFingerprint },
    observation,
    observedAt,
    options,
    defaults: initial,
    variants,
  };
}

/** ACP advertises variants for the active model only. Keep one model list per
 * integration and learn other models' variants on their first selection. */
export class ModelCatalogCache {
  private readonly profiles = new Map<string, ProfileCatalog>();

  private key(profile: Profile) {
    return JSON.stringify([profile.profileId, profile.profileFingerprint]);
  }

  snapshot(): CatalogSnapshot {
    return structuredClone({
      version: 1,
      profiles: Array.from(this.profiles.values(), ({ variants, ...entry }) => ({
        ...entry,
        variants: Array.from(variants, ([id, variant]) => [id, variant ?? null]),
      })),
    });
  }

  /**
   * Restore in LRU (snapshot) order. Entries are validated independently:
   * an invalid or duplicate entry is skipped and the valid entries are
   * salvaged; only a malformed top-level shape restores nothing. The
   * returned observation counter is the max over entries actually restored.
   */
  restore(snapshot: unknown): number {
    this.profiles.clear();
    if (
      !object(snapshot) ||
      snapshot.version !== 1 ||
      !Array.isArray(snapshot.profiles) ||
      snapshot.profiles.length > MAX_PROFILES
    )
      return 0;
    const restored = new Map<string, ProfileCatalog>();
    let observation = 0;
    for (const input of snapshot.profiles) {
      const entry = parseProfile(input);
      if (!entry) continue;
      const key = this.key(entry.profile);
      if (restored.has(key)) continue;
      restored.set(key, entry);
      observation = Math.max(observation, entry.observation);
    }
    for (const [key, entry] of restored) this.profiles.set(key, entry);
    return observation;
  }

  read(
    profile: Profile & Pick<AgentSession, "nativeSessionId" | "modelOptions" | "modelSelection">,
    modelId?: string,
  ): AgentModelOptions | null | undefined {
    const entry = this.profiles.get(this.key(profile));
    if (!entry) return undefined;
    if (!entry.options) return modelId ? undefined : null;
    const id = modelId ?? entry.defaults?.modelId;
    if (!id || !entry.options.models.some((model) => model.id === id) || !entry.variants.has(id))
      return undefined;
    const variant = entry.variants.get(id);
    const options: AgentModelOptions = structuredClone({
      ...entry.options,
      currentModelId: id,
      ...(variant ? { variant } : {}),
    });
    if (options.variant) {
      // A shared catalog carries choices. A variant value belongs either to
      // this session or to the default observed on a fresh native session.
      const local =
        profile.modelOptions?.source === "config-option" &&
        profile.modelOptions.currentModelId === id &&
        !profile.modelSelection?.variantId
          ? profile.modelOptions.variant
          : undefined;
      const initial =
        !profile.nativeSessionId && id === entry.defaults?.modelId
          ? entry.defaults.variantId
          : undefined;
      const current =
        local?.configId === options.variant.configId ? local.currentVariantId : initial;
      if (current && options.variant.variants.some((value) => value.id === current))
        options.variant.currentVariantId = current;
    }
    return options;
  }

  modelKnownUnavailable(profile: Profile, modelId: string): boolean {
    const entry = this.profiles.get(this.key(profile));
    return !!entry && !entry.options?.models.some((model) => model.id === modelId);
  }

  record(
    profile: Profile,
    observation: number,
    observed: AgentModelOptions | null,
    freshSession = false,
    refresh = false,
    observedAt = Date.now(),
  ) {
    const key = this.key(profile),
      previous = this.profiles.get(key);

    if (observed?.source === "legacy" || (previous && observation < previous.observation)) return;
    const variants =
      !refresh && previous
        ? previous.variants
        : new Map<string, AgentModelVariantOptions | undefined>();
    if (observed) {
      const offered = new Set(observed.models.map((model) => model.id));
      for (const id of variants.keys()) if (!offered.has(id)) variants.delete(id);
      variants.delete(observed.currentModelId);
      const variant = observed.variant;
      variants.set(
        observed.currentModelId,
        variant && {
          configId: variant.configId,
          name: variant.name,
          variants: structuredClone(variant.variants),
        },
      );
      if (variants.size > MAX_VARIANTS_PER_PROFILE) variants.delete(variants.keys().next().value!);
    } else variants.clear();
    this.profiles.delete(key);
    this.profiles.set(key, {
      profile: { profileId: profile.profileId, profileFingerprint: profile.profileFingerprint },
      observedAt,
      observation,
      options: observed
        ? {
            source: observed.source,
            configId: observed.configId,
            models: structuredClone(observed.models),
          }
        : null,
      defaults:
        freshSession && observed
          ? { modelId: observed.currentModelId, variantId: observed.variant?.currentVariantId }
          : previous?.defaults,
      variants,
    });
    if (this.profiles.size > MAX_PROFILES) this.profiles.delete(this.profiles.keys().next().value!);
  }
}
