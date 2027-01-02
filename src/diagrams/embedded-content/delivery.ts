import {
  buildEstimationTree,
  calculateEstimationTree,
  readThreePointEstimate,
  weightedEstimate,
} from "../../subsystems/estimation/model.ts";
import {
  buildPlanningModel,
  evaluatePlanningGate,
  planningReadinessInputsOf,
  resolvePlanningSourceEntity,
} from "../../subsystems/progress/planning/model.ts";
import type { ObjectMetadata } from "../contracts.js";
import { flexCardAllowed, validateFlexCard } from "../flex-cards.js";
import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
import {
  array,
  ContentBuilder,
  edgeIdentity,
  entityLabel,
  label,
  linked,
  nodeIdentity,
  record,
  text,
} from "./helpers.js";

/** Explicit templates select fields; source vocabularies remain the field authority. */
const safeFields: Record<string, readonly string[]> = {
  feature: [
    "status",
    "workKind",
    "benefitHypothesis",
    "acceptanceCriteria",
    "costOfDelay",
    "jobDuration",
  ],
  capability: [
    "status",
    "workKind",
    "benefitHypothesis",
    "acceptanceCriteria",
    "costOfDelay",
    "jobDuration",
  ],
  story: ["status", "persona", "need", "benefit", "acceptanceCriteria", "points", "workKind"],
  epic: ["status", "benefitHypothesis", "mvp", "leadingIndicators", "forecastCost", "workKind"],
  specification: [
    "expectedBehavior",
    "acceptanceCriteria",
    "constraints",
    "verification",
    "version",
  ],
  nfr: ["attribute", "threshold", "verification"],
  enabler: ["status", "kind", "scope", "acceptanceCriteria"],
  defect: ["severity", "reproduction", "status"],
  testCase: ["scenario", "expected", "observed", "version"],
  definitionOfDone: ["completionCriteria", "scope", "version"],
  piObjective: ["goal", "commitment", "scope", "plannedBusinessValue", "actualBusinessValue"],
  portfolioOutcome: ["intent", "status", "timeframe", "category", "ambition", "confidence"],
  artOutcome: ["intent", "status", "timeframe", "category", "ambition", "confidence"],
  piOutcome: ["intent", "status", "timeframe", "category", "ambition", "confidence"],
  teamOutcome: ["intent", "status", "timeframe", "category", "ambition", "confidence"],
  keyResult: ["target", "actual", "baseline", "unit"],
  metric: ["actual", "target", "baseline", "unit", "source", "cadence", "kind"],
  pi: ["startDate", "endDate", "capacity"],
  iteration: ["startDate", "endDate", "capacity", "kind"],
  milestone: ["targetDate", "status", "exitCriteria"],
  release: ["releaseDate", "status", "version", "scope", "audience"],
  risk: ["disposition", "impact", "likelihood", "response"],
  aiRisk: ["impact", "likelihood", "response"],
  aiEvaluation: [
    "result",
    "criteria",
    "threshold",
    "method",
    "datasetReference",
    "evaluatedVersion",
  ],
  humanReview: ["result", "criteria", "threshold", "reviewer", "date"],
  aiDecision: ["decision", "rationale", "author", "date"],
  embeddedPolicy: ["rule", "action", "threshold", "escalation", "pillar"],
  hypothesis: ["assumption", "successCriterion", "status"],
  experiment: ["method", "timebox", "finding", "status"],
  evidence: ["finding", "source", "observationDate", "version"],
  insight: ["finding", "recommendation"],
  systemInterface: ["protocol", "contract", "version"],
  solutionIntent: ["currentBehavior", "desiredBehavior", "scope", "version"],
  complianceRequirement: ["obligation", "authority", "evidenceNeeded", "reviewDate"],
  context: ["domainFacts", "assumptions", "environment", "interfaces"],
  intent: ["rationale", "scope"],
  leanBusinessCase: ["hypothesis", "decision", "estimatedInvestment", "leadingIndicators"],
  minimumViableProduct: ["learningGoal", "successCriterion", "scope", "status"],
  roadmap: ["intent", "horizon", "reviewDate", "scope", "approach"],
  investmentStrategy: [
    "investmentHypothesis",
    "allocation",
    "horizon",
    "costAssumptions",
    "reviewDate",
  ],
  leanBudget: ["amount", "currency", "period", "capacityAllocation"],
  budgetGuardrail: ["policy", "reviewCadence"],
  supplierDeliverable: ["expectedDate", "status", "acceptanceCriteria"],
  supplierAgreement: ["scope", "commercialTerms", "status", "reviewCadence"],
  integrationPlan: ["sequence", "readinessCriteria", "status", "owner"],
  designAlternative: ["assumptions", "tradeoffs", "status"],
  assessment: ["findings", "scope", "method", "assessedOn"],
  improvementAction: ["problem", "countermeasure", "successCriterion", "status"],
  customerFeedback: ["observation", "action", "channel", "observationDate"],
  customerResearch: ["researchQuestion", "method", "observationDate"],
  customerJourney: ["goal", "touchpoints", "friction"],
  aiWorkflow: ["purpose", "oversight", "owner", "version"],
  aiAgent: ["purpose", "autonomy", "oversight"],
  aiModel: ["provider", "family", "version", "approved", "evaluatedOn"],
  curatedData: ["provenance", "classification", "freshness", "version"],
  art: ["mission", "cadence", "capacity", "operatingModel"],
  agileTeam: ["mission", "capacity", "workingMethod", "operatingModel", "topology", "activities"],
  solutionTrain: ["mission", "cadence"],
  portfolioBacklog: ["purpose", "wipLimit"],
  solutionTrainBacklog: ["purpose", "wipLimit"],
  artBacklog: ["purpose", "wipLimit"],
  teamBacklog: ["purpose", "wipLimit"],
  safeRole: ["kind", "assignee", "responsibilities"],
  product: ["customerProblem", "valueProposition"],
  productVision: ["customerProblem", "desiredFuture", "horizon"],
  productStrategy: ["market", "differentiation", "valueProposition", "horizon"],
  developmentValueStream: ["trigger", "value", "leadTime", "pattern"],
  operationalValueStream: ["trigger", "customerResult", "leadTime"],
  safeEvent: ["date", "summary", "kind"],
  piOutcomePlanning: ["date", "summary"],
  senseAndRespond: ["date", "summary"],
  customerDemo: ["date", "summary"],
  artPlanningBoard: ["focus", "confidence"],
  piOutcomePlanningBoard: ["focus", "confidence", "decisions"],
  systemModel: ["viewpoint", "modelReference", "version"],
  solutionComponent: ["responsibility", "maturity", "version"],
  sharedPlatform: ["serviceScope", "owner"],
  workAgreement: ["agreement", "appliesTo", "reviewCadence"],
  referenceArchitecture: ["domain", "standards", "version"],
  changeInitiative: ["caseForChange", "intendedResult", "sponsor", "status"],
};

const wbsFields: Record<string, readonly string[]> = {
  "work-package": [
    "wbsCode",
    "status",
    "owner",
    "scope",
    "completionCriteria",
    "plannedWindow",
    "effortHours",
    "budgetAmount",
    "budgetCurrency",
  ],
  deliverable: ["wbsCode", "owner", "scope", "completionCriteria"],
  "control-account": [
    "wbsCode",
    "owner",
    "budgetAmount",
    "budgetCurrency",
    "plannedWindow",
    "scope",
  ],
  "planning-package": [
    "wbsCode",
    "owner",
    "scope",
    "plannedWindow",
    "budgetAmount",
    "budgetCurrency",
  ],
  project: ["wbsCode", "owner", "objective", "scope"],
  phase: ["wbsCode", "owner", "plannedWindow", "scope"],
};

export const DELIVERY_EMBEDDED_KINDS: Readonly<Record<string, readonly string[]>> = {
  planning: ["scope", "phase", "milestone", "syncpoint"],
  estimation: ["root", "section", "task", "category", "role", "estimate", "note"],
  wbs: Object.keys(wbsFields),
  safe: Object.keys(safeFields),
  archimate4: [
    "requirement",
    "principle",
    "assessment",
    "goal",
    "outcome",
    "applicationComponent",
    "service",
    "applicationInterface",
    "businessInterface",
    "technologyInterface",
    "dataObject",
    "businessObject",
    "artifact",
    "capability",
    "valueStream",
    "courseOfAction",
    "workPackage",
    "deliverable",
    "plateau",
    "process",
    "function",
    "event",
  ],
};

/** Only explicitly selected narrative fields receive Markdown semantics. */
const narrativeFields = new Set([
  "description",
  "documentation",
  "body",
  "content",
  "text",
  "summary",
  "statement",
  "rationale",
  "scope",
  "objective",
  "goal",
  "purpose",
  "intent",
  "benefitHypothesis",
  "acceptanceCriteria",
  "need",
  "benefit",
  "mvp",
  "leadingIndicators",
  "expectedBehavior",
  "constraints",
  "verification",
  "reproduction",
  "scenario",
  "expected",
  "observed",
  "completionCriteria",
  "exitCriteria",
  "response",
  "criteria",
  "decision",
  "rule",
  "action",
  "escalation",
  "assumption",
  "assumptions",
  "successCriterion",
  "finding",
  "findings",
  "recommendation",
  "contract",
  "currentBehavior",
  "desiredBehavior",
  "obligation",
  "evidenceNeeded",
  "domainFacts",
  "environment",
  "interfaces",
  "hypothesis",
  "learningGoal",
  "approach",
  "investmentHypothesis",
  "costAssumptions",
  "policy",
  "commercialTerms",
  "sequence",
  "readinessCriteria",
  "tradeoffs",
  "problem",
  "countermeasure",
  "observation",
  "researchQuestion",
  "touchpoints",
  "friction",
  "oversight",
  "mission",
  "activities",
  "responsibilities",
  "customerProblem",
  "valueProposition",
  "desiredFuture",
  "differentiation",
  "customerResult",
  "decisions",
  "responsibility",
  "serviceScope",
  "agreement",
  "standards",
  "caseForChange",
  "intendedResult",
]);

function selectedFields(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  fields: readonly string[],
): void {
  let facts: [string, unknown][] = [];
  const flush = () => {
    builder.facts("Properties", facts);
    facts = [];
  };
  for (const key of fields) {
    const specification = context.type.properties?.[key];
    // Historical/foreign undeclared properties never acquire current type semantics.
    if (!specification) continue;
    const value = context.entity.properties[key],
      name = specification.label ?? label(key);
    if (typeof value === "string" && narrativeFields.has(key) && specification.type === "string") {
      if (value.trim()) {
        flush();
        builder.markdown(name, value);
      }
    } else facts.push([name, value]);
  }
  flush();
}

function relatedRows(context: EmbeddedContentContext): string[][] {
  const id = context.entity.id;
  return Object.values(context.document.relationships)
    .filter((edge) => edge.sourceId === id || edge.targetId === id)
    .sort((a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id))
    .map((edge) => {
      const type = context.profile.edgeTypes.find((type) => type.id === edge.type);
      const incoming = edge.targetId === id && edge.sourceId !== id;
      return [
        type?.label ?? edgeIdentity(context, edge).kind,
        incoming ? "Incoming" : "Outgoing",
        entityLabel(context, incoming ? edge.sourceId : edge.targetId),
        text(edge.label),
      ];
    });
}

function safeContent(context: EmbeddedContentContext): EmbeddedContent {
  const builder = new ContentBuilder();
  selectedFields(builder, context, safeFields[context.kind]!);
  builder.table(
    "Related objects",
    ["Relationship", "Direction", "Object", "Label"],
    relatedRows(context),
  );
  return builder.build();
}

function wbsContent(context: EmbeddedContentContext): EmbeddedContent {
  const builder = new ContentBuilder();
  selectedFields(builder, context, wbsFields[context.kind]!);
  const children = linked(context, context.entity.id, "wbs", "decomposes").sort(
    (a, b) =>
      text(a.properties.wbsCode).localeCompare(text(b.properties.wbsCode), undefined, {
        numeric: true,
      }) || a.id.localeCompare(b.id),
  );
  builder.table(
    "Child scope",
    ["Code", "Element", "Owner", "Recorded status", "Planned window"],
    children.map((child) => [
      child.properties.wbsCode,
      child.label,
      child.properties.owner,
      child.properties.status,
      child.properties.plannedWindow,
    ]),
  );
  return builder.build();
}

function planningContent(context: EmbeddedContentContext): EmbeddedContent {
  const { entity, kind } = context,
    properties = entity.properties,
    builder = new ContentBuilder();
  if (kind === "scope")
    builder.fields("Planning horizon", properties, [
      "horizonStart",
      "horizonFinish",
      "statusDate",
      "owner",
    ]);
  else if (kind === "phase") builder.fields("Responsibility", properties, ["owner"]);
  else
    builder.fields("Target", properties, [
      "date",
      ...(kind === "milestone" ? ["state"] : ["policy", "quorum"]),
      "owner",
    ]);
  if (kind === "syncpoint") {
    const gate = evaluatePlanningGate(
      entity,
      planningReadinessInputsOf(entity),
      (targetType, targetId) => resolvePlanningSourceEntity(context.document, targetType, targetId),
    );
    builder.facts(
      "Readiness",
      [
        ["State", gate.state],
        ["Policy", gate.policy],
        ["Required inputs", gate.required],
        ["Threshold", gate.threshold],
        ["Accepted", gate.accepted],
        ["Rejected", gate.rejected],
        ["Unknown or stale", gate.unknown],
      ],
      "calculated",
    );
    builder.table(
      "Readiness inputs",
      ["Input", "Required", "Current decision", "Evidence"],
      gate.clauses.map((clause) => [clause.label, clause.required, clause.state, clause.evidence]),
    );
  }
  if (kind === "scope" || kind === "phase") {
    const model = buildPlanningModel(
      context.document,
      context.profile,
      kind === "scope" ? { scopeId: entity.id } : {},
    );
    const row = model.rows.find((row) => row.id === entity.id),
      byId = new Map(model.rows.map((row) => [row.id, row]));
    if (row) {
      const descendants = new Set<string>(),
        pending = [...row.childIds];
      while (pending.length) {
        const id = pending.pop()!;
        if (descendants.has(id) || id === entity.id) continue;
        descendants.add(id);
        pending.push(...(byId.get(id)?.childIds ?? []));
      }
      const all = [...descendants].flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
      builder.facts(
        "Scheduled descendants",
        [
          ["Start", row.startDate ?? "Unscheduled"],
          ["Finish", row.finishDate ?? "Unscheduled"],
          ["Coverage", `${row.coverage.scheduled} / ${row.coverage.total}`],
          ["Unscheduled items", Math.max(0, row.coverage.total - row.coverage.scheduled)],
          ["Tasks", all.filter((row) => row.kind === "task").length],
          ["Milestones", all.filter((row) => row.kind === "milestone").length],
          ["Synchronization points", all.filter((row) => row.kind === "syncpoint").length],
        ],
        "calculated",
      );
      builder.table(
        "Child plan",
        ["Element", "Kind", "Start", "Finish", "Coverage"],
        row.childIds.flatMap((id) => {
          const child = byId.get(id);
          return child
            ? [
                [
                  child.label,
                  child.kind,
                  child.startDate ?? "Unscheduled",
                  child.finishDate ?? "Unscheduled",
                  `${child.coverage.scheduled} / ${child.coverage.total}`,
                ],
              ]
            : [];
        }),
      );
      const affected = new Set([entity.id, ...descendants]);
      const issues = model.diagnostics.filter((issue) =>
        issue.elementIds.some((id) => affected.has(id)),
      );
      builder.table(
        "Planning diagnostics",
        ["Severity", "Finding"],
        issues.map((issue) => [issue.severity, issue.message]),
        "calculated",
      );
    } else
      builder.notice(
        "This element has no resolved planning row. Its current source properties are shown above.",
      );
  }
  if (kind === "milestone") builder.markdown("Completion evidence", properties.evidence);
  builder.markdown("Description", properties.description);
  builder.table(
    "Date dependencies",
    ["Direction", "Item", "Constraint", "Lag (days)"],
    buildPlanningModel(context.document, context.profile)
      .links.filter(
        (edge) =>
          edge.kind === "precedes" && (edge.sourceId === entity.id || edge.targetId === entity.id),
      )
      .map((edge) => [
        edge.sourceId === entity.id ? "Successor" : "Predecessor",
        entityLabel(context, edge.sourceId === entity.id ? edge.targetId : edge.sourceId),
        edge.dependency ?? "FS",
        edge.lagDays ?? 0,
      ]),
  );
  return builder.build();
}

function estimationContent(context: EmbeddedContentContext): EmbeddedContent {
  const { entity, kind } = context,
    builder = new ContentBuilder();
  if (kind === "note")
    return builder
      .fields("Note", entity.properties, ["kind"])
      .markdown("Description", entity.properties.description)
      .build();
  const tree = buildEstimationTree(context.document, context.profile, { rootId: entity.id });
  const calculation = calculateEstimationTree(tree, entity.id),
    rollup = calculation.rollups[entity.id] ?? calculation.summary;
  if (kind === "estimate") {
    const points = readThreePointEstimate(entity);
    builder.fields("Three-point estimate (SP)", entity.properties, [
      "optimistic",
      "mostLikely",
      "pessimistic",
    ]);
    if (points)
      builder.facts("Weighted estimate", [["SP", weightedEstimate(points)]], "calculated");
    else
      builder.notice(
        rollup.status === "invalid"
          ? "The estimate is invalid. Review its source values."
          : "This estimate is unestimated; no zero value is inferred.",
      );
  }
  builder.facts(
    "Estimate coverage",
    [
      ["State", rollup.status],
      ["Complete", rollup.complete],
      ["Contributions", rollup.estimateCount],
      ["Estimated", rollup.estimatedCount],
      ["Unestimated", rollup.unestimatedCount],
      ["Unallocated items", rollup.unallocatedTaskCount],
      ["Unallocated roles", rollup.unallocatedRoleCount],
    ],
    "calculated",
  );
  const totals = rollup.total ?? (rollup.estimatedCount > 0 ? rollup.knownSubtotal : null);
  if (totals && kind !== "estimate")
    builder.facts(
      rollup.complete ? "Total (SP)" : "Known subtotal (SP)",
      [
        ["Optimistic", totals.optimistic],
        ["Most likely", totals.mostLikely],
        ["Pessimistic", totals.pessimistic],
        ["Weighted", totals.weighted],
      ],
      "calculated",
    );
  const root = tree.nodes.find((node) => node.id === entity.id);
  builder.table(
    "Child estimates",
    ["Item", "State", "Weighted SP", "Contributions"],
    (root?.childIds ?? []).flatMap((id) => {
      const child = tree.nodes.find((node) => node.id === id),
        total = calculation.rollups[id];
      if (!child || child.kind === "note" || !total) return [];
      const known =
        total.total?.weighted ??
        (total.estimatedCount > 0 ? total.knownSubtotal?.weighted : undefined);
      return [
        [
          child.label,
          total.status,
          known === undefined
            ? "Unestimated"
            : `${known}${total.complete ? "" : " (known subtotal)"}`,
          total.estimateCount,
        ],
      ];
    }),
    "calculated",
  );
  builder.markdown("Description", entity.properties.description);
  builder.table(
    "Attached notes",
    ["Kind", "Note", "Description"],
    linked(context, entity.id, "estimation", "parent-of")
      .filter((child) => nodeIdentity(context, child).kind === "note")
      .map((child) => [child.properties.kind, child.label, child.properties.description]),
  );
  builder.table(
    "Estimation diagnostics",
    ["Severity", "Finding"],
    calculation.diagnostics.map((issue) => [issue.severity, issue.message]),
    "calculated",
  );
  return builder.build();
}

function localSchema(schema: unknown, root: ObjectMetadata, depth = 0): Record<string, unknown> {
  if (depth > 12) return {};
  const current = record(schema),
    ref = current.$ref;
  if (typeof ref !== "string") return current;
  if (!ref.startsWith("#/")) return {};
  let target: unknown = root;
  try {
    for (const part of decodeURIComponent(ref.slice(2)).split("/")) {
      const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
      target = Object.hasOwn(record(target), key) ? record(target)[key] : undefined;
    }
  } catch {
    return {};
  }
  return localSchema(target, root, depth + 1);
}

function schemaProperties(
  schema: unknown,
  root: ObjectMetadata,
  depth = 0,
): Record<string, unknown> {
  if (depth > 8) return {};
  const current = localSchema(schema, root);
  return Object.assign(
    {},
    ...array(current.allOf).map((item) => schemaProperties(item, root, depth + 1)),
    record(current.properties),
  );
}

function flexObject(
  builder: ContentBuilder,
  value: unknown,
  schema: unknown,
  root: ObjectMetadata,
  title: string,
  depth = 0,
): void {
  if (depth > 3) {
    builder.notice(`${title}: further nested details are available in the source.`);
    return;
  }
  const object = record(value),
    properties = schemaProperties(schema, root);
  const facts: [string, unknown][] = [];
  for (const [key, spec] of Object.entries(properties)) {
    if (!Object.hasOwn(object, key)) continue;
    const field = localSchema(spec, root),
      name = text(field.title) || label(key),
      data = object[key];
    if (typeof data === "string" && narrativeFields.has(key) && !field.enum && !field.format) {
      builder.markdown(`${title} · ${name}`, data);
    } else if (data && typeof data === "object" && !Array.isArray(data)) {
      flexObject(builder, data, field, root, `${title} · ${name}`, depth + 1);
    } else if (Array.isArray(data) && data.some((item) => item && typeof item === "object")) {
      const itemSchema = localSchema(field.items, root),
        columns = Object.entries(schemaProperties(itemSchema, root));
      if (columns.length)
        builder.table(
          `${title} · ${name}`,
          columns.map(([id, schema]) => text(localSchema(schema, root).title) || label(id)),
          data.map((item) => columns.map(([id]) => record(item)[id])),
          "authored",
        );
      else builder.notice(`${title} · ${name}: structured values are available in the source.`);
    } else facts.push([name, data]);
  }
  builder.facts(title, facts);
}

function archimateContent(context: EmbeddedContentContext): EmbeddedContent {
  const { entity, document } = context,
    builder = new ContentBuilder();
  for (const card of entity.flex ?? []) {
    const definition = document.flexCardTypes?.[card.type];
    if (
      !definition ||
      !flexCardAllowed(definition, "node", entity.type) ||
      validateFlexCard(card, definition).length
    ) {
      builder.notice(
        `Detail card "${card.type}" has no matching valid schema for this node. Open its source to inspect it.`,
      );
      continue;
    }
    const title = definition.name ?? card.type;
    flexObject(builder, card.card, definition.schema, definition.schema, title);
  }
  builder.table(
    "Ports",
    ["Port", "Direction", "Property"],
    (entity.ports ?? []).map((port) => [port.label, port.direction, port.property]),
    "authored",
  );
  builder.facts(
    "Tags",
    Object.entries(entity.tags ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  );
  builder.table(
    "Related objects",
    ["Relationship", "Direction", "Object", "Label"],
    relatedRows(context),
  );
  return builder.build();
}

export function deliveryEmbeddedContent(
  context: EmbeddedContentContext,
): EmbeddedContent | undefined {
  if (
    context.type.sourceKind === "dot-local" ||
    !DELIVERY_EMBEDDED_KINDS[context.system]?.includes(context.kind)
  )
    return;
  switch (context.system) {
    case "planning":
      return planningContent(context);
    case "estimation":
      return estimationContent(context);
    case "wbs":
      return wbsContent(context);
    case "safe":
      return safeContent(context);
    case "archimate4":
      return archimateContent(context);
  }
}
