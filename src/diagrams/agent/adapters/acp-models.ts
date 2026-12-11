import type {
  AgentModelOption,
  AgentModelOptions,
  AgentModelVariantOptions,
} from "../contracts.ts";
import { AcpError } from "./acp.ts";

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
function text(value: unknown, limit = 512): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= limit && !value.includes("\0")
  );
}
function invalid(): never {
  throw new AcpError("The agent returned invalid model choices.", "ACP_INVALID_MODELS");
}
function model(value: unknown, legacy = false, group?: string): AgentModelOption {
  if (!object(value)) return invalid();
  const id = legacy ? value.modelId : value.value;
  if (
    !text(id) ||
    !text(value.name) ||
    (value.description !== undefined &&
      (typeof value.description !== "string" ||
        value.description.length > 4096 ||
        value.description.includes("\0")))
  )
    return invalid();
  return {
    id,
    name: value.name,
    ...(typeof value.description === "string" ? { description: value.description } : {}),
    ...(group ? { group } : {}),
  };
}
function checked(options: AgentModelOptions): AgentModelOptions {
  if (
    options.models.length > 2048 ||
    new Set(options.models.map((item) => item.id)).size !== options.models.length ||
    Buffer.byteLength(JSON.stringify(options)) > 256 * 1024
  )
    return invalid();
  return options;
}

function selectChoices(selected: Record<string, unknown>): AgentModelOption[] {
  if (
    !text(selected.id) ||
    !text(selected.currentValue) ||
    !Array.isArray(selected.options) ||
    selected.options.length > 2048
  )
    return invalid();
  const grouped =
    selected.options.length > 0 &&
    object(selected.options[0]) &&
    Object.hasOwn(selected.options[0], "group");
  const choices: AgentModelOption[] = [];
  const groups = new Set<string>();
  for (const option of selected.options) {
    if (grouped) {
      if (
        !object(option) ||
        !text(option.group) ||
        !text(option.name) ||
        !Array.isArray(option.options) ||
        groups.has(option.group) ||
        option.options.length + choices.length > 2048
      )
        return invalid();
      groups.add(option.group);
      for (const entry of option.options) choices.push(model(entry, false, option.name));
    } else choices.push(model(option));
  }
  if (new Set(choices.map((item) => item.id)).size !== choices.length) return invalid();
  return choices;
}

function variantOptions(
  candidates: Record<string, unknown>[],
): AgentModelVariantOptions | undefined {
  // The category identifies the selector; its id and values remain agent-owned.
  const selected = candidates.find((item) => item.category === "thought_level");
  if (!selected) return undefined;
  if (!text(selected.name) || !text(selected.id) || !text(selected.currentValue)) return invalid();
  return {
    configId: selected.id,
    name: selected.name,
    currentVariantId: selected.currentValue,
    variants: selectChoices(selected),
  };
}

/** v1 config options are authoritative; keep category-free older model selectors usable. */
export function configModelOptions(value: unknown): AgentModelOptions | null {
  if (value === undefined) return null;
  if (!Array.isArray(value) || value.length > 128) return invalid();
  const candidates = value.filter((item) => object(item) && item.type === "select");
  const selected =
    candidates.find((item) => item.category === "model") ??
    candidates.find((item) => item.category === undefined && item.id === "model");
  if (!selected) return null;
  const models = selectChoices(selected),
    variant = variantOptions(candidates);
  return checked({
    source: "config-option",
    configId: selected.id as string,
    currentModelId: selected.currentValue as string,
    models,
    ...(variant ? { variant } : {}),
  });
}

/** Only peers that actually advertise the removed models field get the legacy method. */
export function sessionModelOptions(response: Record<string, unknown>): AgentModelOptions | null {
  const options = configModelOptions(response.configOptions);
  if (options) return options;
  if (response.models === undefined || response.models === null) return null;
  const legacy = response.models;
  if (
    !object(legacy) ||
    !text(legacy.currentModelId) ||
    !Array.isArray(legacy.availableModels) ||
    legacy.availableModels.length > 2048
  )
    return invalid();
  return checked({
    source: "legacy",
    currentModelId: legacy.currentModelId,
    models: legacy.availableModels.map((item) => model(item, true)),
  });
}
