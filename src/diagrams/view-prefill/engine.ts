import {
  DomainError,
  type EdgeType,
  type ModelDocument,
  type NodeType,
  type Profile,
} from "../contracts.js";
import {
  DOT_LOCAL_SYSTEM_ID,
  dotLocalTypeOrigin,
  isCanonicalDotLocalSourceSystem,
} from "../dot-local/catalog.js";
import { allowsEdgeType, allowsNodeType, entityCaption, viewTypeFor } from "../projections.js";
import { viewPrefillCatalog } from "./catalog.js";
import type {
  CompiledViewPrefill,
  PrefillParameter,
  PrefillRecipe,
  PrefillRule,
  PrefillTypeOption,
  PrefillTypeSelection,
  PrefillValues,
} from "./contracts.js";
import { selectionPrefillQuery } from "./generic/query.js";
import { viewPrefillQuery } from "./query.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const setof = (ids: readonly string[]): Record<string, boolean> =>
  Object.fromEntries(ids.map((id) => [id, true]));

/** Resolve declared origins, including hashed qualified IDs and retained native source packs.
 * A coincidentally identical local name in another subsystem is never a match.
 */
function matches(
  profile: Profile,
  type: NodeType | EdgeType,
  system: string,
  selector: string,
  sourceKind?: "dot-local",
): boolean {
  const separator = selector.indexOf(":");
  const wantedSystem = separator < 0 ? system : selector.slice(0, separator);
  const wantedType = separator < 0 ? selector : selector.slice(separator + 1);
  const local = type.localTypeId ?? type.id;
  let owner = type.systemId ?? profile.id;
  if (
    sourceKind &&
    type.sourceKind !== sourceKind &&
    owner !== DOT_LOCAL_SYSTEM_ID &&
    !(owner === profile.id && isCanonicalDotLocalSourceSystem(profile.id, profile.version))
  )
    return false;
  if (owner === DOT_LOCAL_SYSTEM_ID || (type.sourceKind === "dot-local" && owner === "dot-local")) {
    owner = dotLocalTypeOrigin(local).systemId ?? owner;
  }
  const sameSystem =
    wantedSystem === "any" ||
    owner === wantedSystem ||
    (wantedSystem === "safe" && ["safe", "safe-core", "safe-ai"].includes(owner));
  return sameSystem && (wantedType === "*" || local === wantedType);
}

function resolved(
  profile: Profile,
  viewTypeId: string,
  kind: "node" | "edge",
  system: string,
  selectors: readonly string[],
  sourceKind?: "dot-local",
): string[] {
  const types = kind === "node" ? profile.nodeTypes : profile.edgeTypes;
  const allowed = kind === "node" ? allowsNodeType : allowsEdgeType;
  return types
    .filter(
      (type) =>
        allowed(profile, viewTypeId, type.id) &&
        selectors.some((selector) => matches(profile, type, system, selector, sourceKind)),
    )
    .map((type) => type.id)
    .sort(compare);
}

function nodeParameterTypes(
  profile: Profile,
  viewTypeId: string,
  parameter: Extract<PrefillParameter, { kind: "node" | "nodes" }>,
): string[] {
  return resolved(
    profile,
    viewTypeId,
    "node",
    parameter.systemId ?? "any",
    parameter.nodeTypes,
    parameter.sourceKind,
  );
}

export function viewPrefillRecipes(profile: Profile, viewTypeId: string): PrefillRecipe[] {
  if (!viewTypeFor(profile, viewTypeId)) return [];
  return viewPrefillCatalog.filter((recipe) =>
    recipe.parameters.every(
      (parameter) =>
        (parameter.kind !== "node" && parameter.kind !== "nodes") ||
        (parameter.kind === "node" && parameter.optional) ||
        nodeParameterTypes(
          profile,
          viewTypeId,
          parameter as Extract<PrefillParameter, { kind: "node" | "nodes" }>,
        ).length > 0,
    ),
  );
}

export function prefillDefaults(recipe: PrefillRecipe): PrefillValues {
  return Object.fromEntries(
    recipe.parameters.map((parameter) => [parameter.id, structuredClone(parameter.default)]),
  );
}

export function prefillAnchorOptions(
  document: ModelDocument,
  profile: Profile,
  viewTypeId: string,
  parameter: PrefillParameter,
): { id: string; label: string; type: string }[] {
  if (parameter.kind !== "node" && parameter.kind !== "nodes") return [];
  const allowed = new Set(nodeParameterTypes(profile, viewTypeId, parameter));
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  return Object.values(document.entities)
    .filter((node) => allowed.has(node.type))
    .map((node) => ({
      id: node.id,
      label: entityCaption(node, types.get(node.type), document),
      type: node.type,
    }))
    .sort((a, b) => compare(a.label, b.label) || compare(a.id, b.id));
}

export function prefillTypeOptions(
  profile: Profile,
  viewTypeId: string,
  recipe: PrefillRecipe,
): { nodes: PrefillTypeOption[]; edges: PrefillTypeOption[] } {
  const nodeSelectors = [
    ...recipe.parameters.flatMap((parameter) =>
      parameter.kind === "node" || parameter.kind === "nodes" ? parameter.nodeTypes : [],
    ),
    ...recipe.stages.flatMap((stage) =>
      stage.rules.flatMap((rule) => [...(rule.from ?? []), ...rule.to]),
    ),
  ];
  const edgeSelectors = recipe.stages.flatMap((stage) => stage.rules.flatMap((rule) => rule.edges));
  const nodes = new Set(
    resolved(profile, viewTypeId, "node", recipe.systemId, nodeSelectors, recipe.sourceKind),
  );
  const edges = new Set(
    resolved(profile, viewTypeId, "edge", recipe.systemId, edgeSelectors, recipe.sourceKind),
  );
  return {
    nodes: profile.nodeTypes
      .filter((type) => allowsNodeType(profile, viewTypeId, type.id))
      .map((type) => ({
        id: type.id,
        label: type.label,
        selected: !!recipe.inventory || !!recipe.graph || nodes.has(type.id),
      })),
    edges: profile.edgeTypes
      .filter((type) => allowsEdgeType(profile, viewTypeId, type.id))
      .map((type) => ({
        id: type.id,
        label: type.label,
        selected: !!recipe.inventory || !!recipe.graph || edges.has(type.id),
      })),
  };
}

function parameters(
  document: ModelDocument,
  profile: Profile,
  viewTypeId: string,
  recipe: PrefillRecipe,
  supplied: PrefillValues,
): PrefillValues {
  const known = new Set(recipe.parameters.map((parameter) => parameter.id));
  if (Object.keys(supplied).some((key) => !known.has(key)))
    throw new DomainError(
      "PREFILL_PARAMETERS",
      "This recipe has changed. Review its current parameters.",
    );
  const values = { ...prefillDefaults(recipe), ...supplied };
  for (const parameter of recipe.parameters) {
    const value = values[parameter.id];
    const invalid = (reason: string): never => {
      throw new DomainError("PREFILL_PARAMETERS", `${parameter.label}: ${reason}`);
    };
    switch (parameter.kind) {
      case "boolean":
        if (typeof value !== "boolean") invalid("choose true or false.");
        break;
      case "integer":
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < parameter.min ||
          value > parameter.max
        )
          invalid(`enter a whole number from ${parameter.min} to ${parameter.max}.`);
        break;
      case "enum":
        if (
          typeof value !== "string" ||
          !parameter.options.some((option) => option.value === value)
        )
          invalid("choose an available option.");
        break;
      case "node": {
        if (parameter.optional && value === "") break;
        if (typeof value !== "string" || !Object.hasOwn(document.entities, value))
          invalid("select an existing object.");
        const node = document.entities[String(value)];
        if (!nodeParameterTypes(profile, viewTypeId, parameter).includes(node.type))
          invalid("the selected object is incompatible with this view or recipe.");
        break;
      }
      case "nodes": {
        if (
          !Array.isArray(value) ||
          value.some((id) => typeof id !== "string") ||
          value.length < parameter.min ||
          value.length > parameter.max
        )
          invalid(`choose between ${parameter.min} and ${parameter.max} existing objects.`);
        const ids = value as string[];
        if (new Set(ids).size !== ids.length) invalid("choose each existing object once.");
        const allowed = new Set(nodeParameterTypes(profile, viewTypeId, parameter));
        for (const id of ids)
          if (!Object.hasOwn(document.entities, id) || !allowed.has(document.entities[id]!.type))
            invalid(
              "a selected object is missing or incompatible with this view. Reload and revise the selection.",
            );
        values[parameter.id] = [...ids].sort(compare);
        break;
      }
    }
  }
  return values;
}

function selectionTypes(
  choices: readonly string[] | undefined,
  options: PrefillTypeOption[],
  label: string,
): string[] {
  const result = choices ?? options.filter((option) => option.selected).map((option) => option.id);
  const allowed = new Set(options.map((option) => option.id));
  if (result.some((type) => !allowed.has(type)))
    throw new DomainError(
      "PREFILL_TYPES",
      `A selected ${label} type is unavailable in this view. Review the type choices.`,
    );
  return [...new Set(result)].sort(compare);
}

export function compileViewPrefill(
  document: ModelDocument,
  profile: Profile,
  viewTypeId: string,
  recipeId: string,
  supplied: PrefillValues = {},
  selection: PrefillTypeSelection = {},
): CompiledViewPrefill {
  const recipe = viewPrefillRecipes(profile, viewTypeId).find(
    (candidate) => candidate.id === recipeId,
  );
  if (!recipe)
    throw new DomainError(
      "PREFILL_RECIPE",
      "This query is unavailable for the selected view type. Choose a compatible query.",
    );
  const values = parameters(document, profile, viewTypeId, recipe, supplied);
  const options = prefillTypeOptions(profile, viewTypeId, recipe);
  const nodeTypes = selectionTypes(selection.nodeTypes, options.nodes, "node");
  const edgeTypes = selectionTypes(selection.edgeTypes, options.edges, "relationship");
  const anchors = Object.fromEntries(
    recipe.parameters
      .filter((parameter) => parameter.kind === "node" && values[parameter.id] !== "")
      .map((parameter) => [parameter.id, String(values[parameter.id])]),
  );
  const anchorIds = [
    ...Object.entries(anchors),
    ...recipe.parameters.flatMap((parameter) =>
      parameter.kind === "nodes"
        ? (values[parameter.id] as string[]).map((id) => [parameter.id, id] as [string, string])
        : [],
    ),
  ];
  for (const [parameter, id] of anchorIds) {
    if (!nodeTypes.includes(document.entities[id].type))
      throw new DomainError(
        "PREFILL_TYPES",
        `Keep the ${recipe.parameters.find((item) => item.id === parameter)!.label} type selected so the anchor remains in the view.`,
      );
  }
  if (recipe.graph)
    return {
      recipe,
      values,
      nodeTypes,
      edgeTypes,
      requiresModelScope: true,
      request: {
        language: "jq",
        resultKind: "selection",
        expression: selectionPrefillQuery,
        parameters: {
          recipe: recipe.id,
          version: recipe.version,
          mode: recipe.graph,
          seeds: values.seeds,
          incomingDepth: values.incomingDepth ?? 0,
          outgoingDepth: values.outgoingDepth ?? 0,
          maxPathDepth: values.maxPathDepth ?? 1,
          nodeTypes: setof(nodeTypes),
          edgeTypes: setof(edgeTypes),
          edgeMode: values.edgeMode,
          maxNodes: values.maxNodes,
          maxEdges: values.maxEdges,
        },
      },
    };
  const anchorTypes = Object.fromEntries(
    recipe.parameters.flatMap((parameter) =>
      parameter.kind === "node"
        ? [[parameter.id, setof(nodeParameterTypes(profile, viewTypeId, parameter))]]
        : [],
    ),
  );
  const compileRules = (rules: readonly PrefillRule[], scope: string) =>
    rules
      .filter((rule) => !rule.when || values[rule.when] === true)
      .map((rule) => ({
        direction: rule.direction,
        edges: setof(
          resolved(profile, scope, "edge", recipe.systemId, rule.edges, recipe.sourceKind),
        ),
        from: rule.from
          ? setof(resolved(profile, scope, "node", recipe.systemId, rule.from, recipe.sourceKind))
          : null,
        to: setof(resolved(profile, scope, "node", recipe.systemId, rule.to, recipe.sourceKind)),
      }));
  const stages = recipe.stages.map((stage) => {
    const question = stage.missingLinks?.cases.find(
      (candidate) => candidate.value === values[stage.missingLinks!.parameter],
    );
    const missingLinks = question
      ? {
          nodeTypes: setof(
            resolved(
              profile,
              "general",
              "node",
              recipe.systemId,
              question.nodeTypes,
              recipe.sourceKind,
            ),
          ),
          rules: compileRules(question.rules, "general"),
        }
      : null;
    if (
      missingLinks &&
      (!Object.keys(missingLinks.nodeTypes).length ||
        !missingLinks.rules.length ||
        missingLinks.rules.some(
          (rule) =>
            !Object.keys(rule.edges).length ||
            !Object.keys(rule.to).length ||
            (rule.from !== null && !Object.keys(rule.from).length),
        ))
    )
      throw new DomainError(
        "PREFILL_COVERAGE",
        "This recorded-link question requires native types or relationships that are unavailable in the loaded profile. Choose another question.",
      );
    return {
      id: stage.id,
      from: stage.from,
      depth: stage.depth ? Number(values[stage.depth]) : 1,
      rules: stage.when && values[stage.when] !== true ? [] : compileRules(stage.rules, viewTypeId),
      missingLinks,
    };
  });
  const traversalEdges = recipe.stages.flatMap((stage) =>
    stage.rules.flatMap((rule) =>
      resolved(profile, viewTypeId, "edge", recipe.systemId, rule.edges, recipe.sourceKind),
    ),
  );
  const inspectionRules = stages.flatMap((stage) => stage.missingLinks?.rules ?? []);
  const requiresModelScope = recipe.stages.some((stage) => !!stage.missingLinks);
  return {
    recipe,
    values,
    nodeTypes,
    edgeTypes,
    ...(requiresModelScope ? { requiresModelScope: true } : {}),
    request: {
      language: "jq",
      resultKind: "selection",
      expression: viewPrefillQuery,
      parameters: {
        recipe: recipe.id,
        version: recipe.version,
        inventory: !!recipe.inventory,
        anchors,
        anchorTypes,
        stages,
        nodeTypes: setof(nodeTypes),
        edgeTypes: setof(edgeTypes),
        walkNodeTypes: setof(options.nodes.map((type) => type.id)),
        walkEdgeTypes: setof(traversalEdges),
        requiresModelScope,
        inspectionEdgeTypes: setof(inspectionRules.flatMap((rule) => Object.keys(rule.edges))),
        inspectionNodeTypes: setof([
          ...stages.flatMap((stage) => Object.keys(stage.missingLinks?.nodeTypes ?? {})),
          ...inspectionRules.flatMap((rule) => [
            ...Object.keys(rule.from ?? {}),
            ...Object.keys(rule.to),
          ]),
        ]),
        edgeMode: recipe.inventory ? "all" : values.edgeMode,
        maxNodes: values.maxNodes,
        maxEdges: values.maxEdges,
      },
    },
  };
}
