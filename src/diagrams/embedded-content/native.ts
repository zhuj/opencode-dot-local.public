import { Schema } from "effect";
import { taskQueueDefinition, workItemDefinition } from "../../subsystems/progress/registry.js";
import { safeDefinitions } from "../../subsystems/safe/registry.js";
import { structreeDefinitions } from "../../subsystems/structree/registry.js";
import { VerificationObservationSchema } from "../../subsystems/workflows/contracts.js";
import { currentDiscovery } from "../../subsystems/workflows/discovery.js";
import {
  type CurrentCriterion,
  evaluateVerificationObservation,
} from "../../subsystems/workflows/verification.js";
import { DiscoveryEntrySchema } from "../../subsystems/workflows/workflow-record-schemas.js";
import type { Entity } from "../contracts.js";
import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
import {
  array,
  at,
  ContentBuilder,
  edges,
  entityLabel,
  label,
  nativeLabel,
  record,
  text,
} from "./helpers.js";

const definitions = new Map(
  [...structreeDefinitions, ...safeDefinitions, workItemDefinition, taskQueueDefinition].map(
    (definition) => [definition.name, definition],
  ),
);
const memoryRelations = [
  "buildsOn",
  "supersedes",
  "contradicts",
  "relatedTo",
  "implements",
  "constrains",
  "motivatedBy",
  "validatedBy",
];

function reference(value: unknown): string {
  const source = record(value);
  return [text(source.path ?? source.reference), text(source.locator)].filter(Boolean).join(" · ");
}

function relations(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  sourceType: string,
  object: Record<string, unknown>,
): void {
  const descriptors =
    definitions.get(sourceType)?.relations ??
    (sourceType === "memory"
      ? memoryRelations.map((path) => ({ path, targetType: "memory", cardinality: "many" }))
      : []);
  const rows: unknown[][] = [];
  for (const descriptor of descriptors) {
    const value = at(object, `relations.${descriptor.path}`);
    const values = descriptor.cardinality === "many" ? array(value) : [value];
    for (const id of values)
      if (typeof id === "string" && id.trim())
        rows.push([
          descriptor.path.split(".").map(label).join(" · "),
          nativeLabel(context, descriptor.targetType, id),
        ]);
  }
  builder.table("References", ["Relationship", "Target"], rows);
}

/** Use source-projected relations, rather than canvas containment, to find related records. */
function incoming(context: EmbeddedContentContext, sourceType: string, field?: string): Entity[] {
  const seen = new Set<string>();
  return Object.values(context.document.relationships)
    .flatMap((edge) => {
      if (
        edge.targetId !== context.entity.id ||
        (field && edge.sourcePortId !== `relations.${field}`)
      )
        return [];
      const source = context.document.entities[edge.sourceId];
      if (!source || source.properties.sourceType !== sourceType || seen.has(source.id)) return [];
      seen.add(source.id);
      return [source];
    })
    .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}

function relatedRows(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  title: string,
  groups: readonly (readonly [string, string, string?])[],
): void {
  builder.table(
    title,
    ["Type", "Record"],
    groups.flatMap(([type, caption, field]) =>
      incoming(context, type, field).map((entity) => [caption, entity.label]),
    ),
  );
}

function sourceEvidence(builder: ContentBuilder, object: Record<string, unknown>): void {
  builder.table(
    "Files and symbols",
    ["File", "Symbol", "Role"],
    array(object.fileBindings)
      .map(record)
      .map((binding) => [binding.path, binding.symbol, binding.role]),
    "authored",
  );
  builder.table(
    "Evidence",
    ["Kind", "Description", "Source", "Recorded"],
    array(object.evidences)
      .map(record)
      .map((evidence) => [
        evidence.kind,
        evidence.description,
        reference(evidence.source),
        evidence.recordedAt,
      ]),
    "authored",
  );
  builder.table(
    "Recorded reviews",
    ["Reviewed", "Scope", "Limitations"],
    array(object.reviews)
      .map(record)
      .sort((a, b) => text(b.reviewedAt).localeCompare(text(a.reviewedAt)))
      .map((review) => [review.reviewedAt, review.scope, review.limitations]),
    "authored",
  );
}

function nativeBody(builder: ContentBuilder, object: Record<string, unknown>, body: string): void {
  if (text(object.description) !== body.trim()) builder.markdown("Description", object.description);
  builder.markdown("Content", body);
}

function assertionValue(value: unknown): string {
  const item = record(value);
  if (item.kind === "reference") return text(item.reference);
  if (item.kind === "literal") return [text(item.value), text(item.unit)].filter(Boolean).join(" ");
  return item.kind === "none" ? "None" : "Unknown";
}

function memory(builder: ContentBuilder, object: Record<string, unknown>, body: string): void {
  nativeBody(builder, object, body);
  if (!body.trim()) builder.notice("This memory has no Markdown content.");
  builder.fields("Memory", object, [
    "category",
    "status",
    "confidence",
    "scope",
    "labels",
    "reviewAfter",
  ]);
  builder.table(
    "Assertions",
    ["Subject", "Predicate", "Value", "Review", "Evidence"],
    array(object.assertions)
      .map(record)
      .map((assertion) => [
        assertion.subject,
        assertion.predicate,
        assertionValue(assertion.object),
        at(assertion, "annotation.reviewState"),
        array(at(assertion, "annotation.evidence")).map(reference).join("; "),
      ]),
    "authored",
  );
}

function experimentProcedure(
  builder: ContentBuilder,
  procedure: Record<string, unknown>,
  snapshot = false,
): void {
  builder.markdown(snapshot ? "Run setup" : "Setup", procedure.setup).table(
    snapshot ? "Run protocol" : "Protocol",
    ["Step", "Instruction"],
    array(procedure.protocol).map((step, index) => [index + 1, step]),
    "authored",
  );
  if (!snapshot)
    builder.table(
      "Acceptance criteria",
      ["Criterion", "Condition"],
      array(procedure.acceptanceCriteria)
        .map(record)
        .map((criterion) => [criterion.id, criterion.text]),
      "authored",
    );
}

function structree(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  kind: string,
  object: Record<string, unknown>,
  body: string,
): void {
  if (kind === "adr")
    builder
      .fields("Decision", object, ["decision.status", "decision.decidedAt"])
      .facts("Decision source", [["Source", reference(at(object, "decision.source"))]]);
  if (kind === "prr")
    builder
      .fields("Requirements", object, ["requirements.status", "requirements.acceptedAt"])
      .markdown("Scope", at(object, "requirements.scope"))
      .facts("Agreement source", [["Source", reference(at(object, "requirements.source"))]]);
  if (kind === "experiment_run") {
    builder.fields("Run", object, ["verdict", "runAt"]).markdown("Report", object.report);
    const procedure = record(object.procedure);
    const criteria = new Map(
      array(procedure.acceptanceCriteria)
        .map(record)
        .map((criterion) => [text(criterion.id), criterion]),
    );
    builder.table(
      "Run criterion results",
      ["Criterion", "Condition in this run", "Result", "Note"],
      array(object.criterionResults)
        .map(record)
        .map((result) => [
          result.criterionId,
          criteria.get(text(result.criterionId))?.text ?? "Unavailable in run snapshot",
          result.status,
          result.note,
        ]),
      "authored",
    );
    experimentProcedure(builder, procedure, true);
  }
  if (kind === "experiment") {
    experimentProcedure(builder, record(object.procedure));
    const runs = incoming(context, "experiment_run", "experiment").sort(
      (a, b) =>
        (Date.parse(text(b.properties.runAt)) || 0) - (Date.parse(text(a.properties.runAt)) || 0) ||
        a.id.localeCompare(b.id),
    );
    builder.table(
      "Available runs · newest first",
      ["Run", "Recorded", "Verdict"],
      runs.map((run) => [run.label, run.properties.runAt, run.properties.verdict]),
    );
  }
  nativeBody(builder, object, body);
  if (kind === "project") {
    builder.table(
      "Saved views",
      ["View", "Model", "View ID"],
      array(object.viewLinks)
        .map(record)
        .map((view) => [view.label ?? view.viewId, view.modelId, view.viewId]),
      "authored",
    );
    relatedRows(builder, context, "Project records", [
      ["project_goal", "Goal", "project"],
      ["prr", "Requirements", "project"],
      ["feature", "Feature", "project"],
    ]);
  }
  if (kind === "project_goal")
    relatedRows(builder, context, "Supporting records", [
      ["prr", "Requirements", "commitment.goals"],
      ["feature", "Feature", "commitment.goals"],
    ]);
  if (kind === "feature")
    relatedRows(builder, context, "Related delivery", [
      ["scenario", "Scenario", "commitment.features"],
      ["work_item", "Work item"],
    ]);
  if (kind === "scenario")
    relatedRows(builder, context, "Acceptance criteria", [
      ["scenario_acceptance_criteria", "Criterion", "scenario"],
    ]);
  if (kind === "scenario_acceptance_criteria")
    relatedRows(builder, context, "Acceptance tests", [["acceptance_test", "Test", "commitsTo"]]);
}

/** Freshness evaluation shares the workflow policy. File content is deliberately unknown here. */
function verification(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  object: Record<string, unknown>,
  partial: boolean,
): void {
  builder
    .fields("Recorded verification", record(object.verification), ["state", "recordedAt"])
    .markdown("Verification note", at(object, "verification.note"))
    .markdown("Verification evidence", at(object, "verification.evidence"))
    .markdown("Recorded test result", at(object, "verification.testResult"));
  const items = array(object.acceptanceItems).map(record);
  const criteria: CurrentCriterion[] = items.map((item) => ({
    type: "work_acceptance",
    id: text(item.id),
    revision: text(item.revision) || null,
    state: partial ? "unknown" : "current",
    reasons: [],
  }));
  for (const intent of array(object.intentRefs).map(record)) {
    const target = record(intent.target);
    if (
      target.type === "scenario_acceptance_criteria" &&
      ["implements", "verifies"].includes(text(intent.role)) &&
      !criteria.some(
        (criterion) => criterion.type === target.type && criterion.id === text(target.id),
      )
    )
      criteria.push({
        type: "scenario_acceptance_criteria",
        id: text(target.id),
        revision: null,
        state: "unknown",
        reasons: [],
      });
  }
  const observations = array(object.verificationObservations).filter(
    Schema.is(VerificationObservationSchema),
  );
  const assessments = observations.map((observation) =>
    evaluateVerificationObservation(observation, { criteria, files: new Map() }),
  );
  if (items.length)
    builder.table(
      "Acceptance and evidence",
      ["Condition", "Recorded check", "Freshness", "Recorded"],
      items.map((item) => {
        const latest = [...assessments]
          .reverse()
          .find((assessment) =>
            assessment.criteria.some(
              (criterion) => criterion.type === "work_acceptance" && criterion.id === item.id,
            ),
          );
        const criterion = latest?.criteria.find(
          (criterion) => criterion.type === "work_acceptance" && criterion.id === item.id,
        );
        return [
          item.text,
          latest?.state ?? "No observation",
          criterion?.freshness ?? "unknown",
          latest?.recordedAt,
        ];
      }),
      "calculated",
    );
  else
    builder.table(
      "Acceptance conditions",
      ["Condition"],
      array(object.acceptance).map((condition) => [condition]),
      "authored",
    );
  if (criteria.some((criterion) => criterion.type === "scenario_acceptance_criteria"))
    builder.table(
      "Linked verification criteria",
      ["Criterion", "Recorded check", "Freshness"],
      criteria
        .filter((criterion) => criterion.type === "scenario_acceptance_criteria")
        .map((criterion) => {
          const latest = [...assessments]
            .reverse()
            .find((assessment) =>
              assessment.criteria.some(
                (scope) => scope.type === criterion.type && scope.id === criterion.id,
              ),
            );
          return [
            nativeLabel(context, criterion.type, criterion.id),
            latest?.state ?? "No observation",
            "unknown",
          ];
        }),
      "calculated",
    );
  if (observations.length)
    builder.notice(
      "Freshness checks compare the current work acceptance contract. Evidence files and linked criterion bodies are not inspected by this preview; unknown freshness does not establish current passing support.",
    );
  if (array(object.verificationObservations).length !== observations.length)
    builder.notice(
      "Some verification observations are invalid and were omitted. Open the source to repair them.",
    );
}

function intentLabel(context: EmbeddedContentContext, target: Record<string, unknown>): string {
  const type = text(target.type),
    id = text(target.id),
    modelId = text(target.modelId);
  if (!type || !id) return "";
  if (!modelId) return nativeLabel(context, type, id);
  if (modelId !== context.document.id) return `${modelId} · ${type} · ${id}`;
  if (type === "view" || type === "node:universal:view")
    return context.document.views[id]?.name ?? `${id} (view unavailable)`;
  if (type.startsWith("edge:")) {
    const relationship = context.document.relationships[id];
    return relationship
      ? `${entityLabel(context, relationship.sourceId)} → ${entityLabel(context, relationship.targetId)}`
      : `${id} (relationship unavailable)`;
  }
  return entityLabel(context, id);
}

function workflows(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  object: Record<string, unknown>,
): void {
  const discovery = array(object.discoveryEntries).filter(Schema.is(DiscoveryEntrySchema));
  if (discovery.length) {
    try {
      const current = currentDiscovery(discovery);
      builder
        .facts(
          "Discovery summary",
          [
            ["Current entries", current.entries.length],
            ["Unresolved entries", current.unresolved.length],
          ],
          "calculated",
        )
        .table(
          "Current discovery",
          ["Kind", "Epistemic status", "Finding", "Resolution", "Sources"],
          current.entries.map((entry) => [
            entry.kind,
            entry.epistemic,
            entry.text,
            entry.kind === "question"
              ? current.questions.find((question) => question.question.id === entry.id)?.state
              : entry.resolution,
            entry.sources
              .map(
                (source) =>
                  `${source.kind}: ${source.reference}${source.locator ? ` · ${source.locator}` : ""}`,
              )
              .join("; "),
          ]),
          "calculated",
        );
    } catch {
      builder.notice("Discovery revisions are ambiguous. Open the source to repair the history.");
    }
  }
  if (array(object.discoveryEntries).length !== discovery.length)
    builder.notice("Invalid discovery entries were omitted from this preview.");
  const publication = array(object.publications).map(record).at(-1);
  if (publication) {
    const plan = record(publication.plan);
    const tasks = array(plan.tasks).map(record);
    const taskTitles = new Map(tasks.map((task) => [text(task.correlationId), text(task.title)]));
    builder
      .facts("Latest publication", [
        ["Title", plan.title],
        ["State", publication.state],
        ["Created", publication.createdAt],
      ])
      .markdown("Plan baseline", plan.baseline)
      .table(
        "Published plan tasks",
        ["Task", "Linked record", "Owner", "Outcome", "Dependencies"],
        tasks.map((task) => [
          task.title,
          nativeLabel(context, "work_item", task.id),
          task.owner,
          task.outcome,
          [
            ...array(task.dependencies).map(
              (id) => taskTitles.get(text(id)) ?? `${text(id)} (unavailable)`,
            ),
            ...array(task.externalDependencies).map((id) => nativeLabel(context, "work_item", id)),
          ].join("; "),
        ]),
        "authored",
      )
      .table(
        "Required plan criteria",
        ["Type", "Criterion"],
        array(plan.requiredCriteria)
          .map(record)
          .map((target) => [target.type, intentLabel(context, target)]),
        "authored",
      );
    if (publication.state !== "published")
      builder.notice(
        "This publication is incomplete; task receipts and coverage remain available in the owning workflow.",
      );
  }
  builder.table(
    "Change proposals",
    ["Status", "Rationale", "Created", "Impact", "Review outcomes"],
    array(object.changeProposals)
      .map(record)
      .reverse()
      .map((proposal) => [
        proposal.status,
        proposal.rationale,
        proposal.createdAt,
        `${array(at(proposal, "impact.affected")).length} affected · ${array(at(proposal, "impact.findings")).length} findings${at(proposal, "impact.complete") === false || at(proposal, "impact.truncated") === true ? " · partial coverage" : ""}`,
        array(proposal.reviews)
          .map(record)
          .map(
            (review) =>
              `${text(review.outcome)}${text(review.note) ? `: ${text(review.note)}` : ""}`,
          )
          .join("; "),
      ]),
    "authored",
  );
  builder.table(
    "Promotions",
    ["Status", "Rationale", "Target", "Created"],
    array(object.promotions)
      .map(record)
      .reverse()
      .map((promotion) => [
        promotion.status,
        promotion.rationale,
        intentLabel(context, record(promotion.target)),
        promotion.createdAt,
      ]),
    "authored",
  );
}

function workItem(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  object: Record<string, unknown>,
  body: string,
): void {
  const task = record(object.task);
  builder
    .facts("Work", [
      ["Kind", task.kind],
      ["Status", object.status],
      ["Owner", object.owner],
    ])
    .markdown("Next action", object.nextAction)
    .table(
      "Blockers",
      ["Blocker"],
      array(object.blockers).map((blocker) => [blocker]),
      "authored",
    );
  const schedules = edges(context, context.entity.id, "planning", "schedules", "in");
  builder.table(
    "Planned schedule",
    ["Scope", "Planned start", "Planned finish"],
    schedules.map((schedule) => [
      entityLabel(context, schedule.sourceId),
      schedule.properties.startDate,
      schedule.properties.finishDate,
    ]),
  );
  builder.fields("Task dates", task, [
    ["scheduledAt", "Intended start"],
    ["deadline", "Deadline"],
    ["startedAt", "Actual start"],
    ["completedAt", "Actual completion"],
  ]);
  builder.markdown("Outcome", object.outcome).table(
    "Stages",
    ["Stage", "Status", "Required", "Note / evidence"],
    array(task.stages)
      .map(record)
      .map((stage) => [
        stage.text,
        stage.status,
        stage.required,
        [text(stage.note), text(stage.evidence)].filter(Boolean).join(" · "),
      ]),
    "authored",
  );
  verification(builder, context, object, context.entity.properties.sourcePartial === true);
  const checkpoint = array(object.checkpoints).map(record).at(-1);
  if (checkpoint)
    builder
      .fields("Latest checkpoint", checkpoint, ["recordedAt", "verificationState"])
      .markdown("Checkpoint", checkpoint.note)
      .markdown(
        "Checkpoint evidence",
        checkpoint.evidence ?? at(checkpoint, "verification.evidence"),
      )
      .markdown(
        "Checkpoint test result",
        checkpoint.testResult ?? at(checkpoint, "verification.testResult"),
      );
  builder.fields("Execution context", record(object.display), [
    "kind",
    "note",
    "owner",
    "target",
    "dependency",
    "eta",
  ]);
  nativeBody(builder, object, body);
  builder
    .facts("Task queue", [["Queue", nativeLabel(context, "task_queue", task.queueId)]], "linked")
    .table(
      "Task requirements",
      ["Relationship", "Task"],
      [
        ...array(task.requiresToFinish).map((id) => [
          "Requires to finish",
          nativeLabel(context, "work_item", id),
        ]),
        ...array(task.relatesTo).map((id) => [
          "Related work",
          nativeLabel(context, "work_item", id),
        ]),
      ],
    )
    .table(
      "Intent",
      ["Role", "Target"],
      array(object.intentRefs)
        .map(record)
        .map((intent) => [intent.role, intentLabel(context, record(intent.target))]),
    );
  const predecessors = edges(context, context.entity.id, "planning", "precedes", "in");
  const successors = edges(context, context.entity.id, "planning", "precedes", "out");
  builder.table(
    "Schedule constraints",
    ["Direction", "Task / milestone", "Dependency", "Lag days"],
    [
      ...predecessors.map((edge) => [
        "Predecessor",
        entityLabel(context, edge.sourceId),
        edge.properties.dependency,
        edge.properties.lagDays,
      ]),
      ...successors.map((edge) => [
        "Successor",
        entityLabel(context, edge.targetId),
        edge.properties.dependency,
        edge.properties.lagDays,
      ]),
    ],
  );
  relatedRows(builder, context, "Child work", [["work_item", "Work item", "parent"]]);
  workflows(builder, context, object);
}

function queue(
  builder: ContentBuilder,
  context: EmbeddedContentContext,
  object: Record<string, unknown>,
  body: string,
): void {
  builder.fields("Queue", object, ["status"]);
  nativeBody(builder, object, body);
  const tasks = Object.values(context.document.entities).filter(
    (entity) =>
      entity.properties.sourceType === "work_item" &&
      entity.properties.sourcePartial !== true &&
      entity.properties.taskQueueId === context.entity.properties.sourceId,
  );
  const statuses = ["planned", "active", "paused", "blocked", "completed", "cancelled"];
  const now = Date.parse(context.now ?? new Date().toISOString());
  const active = tasks.filter(
    (task) => !["completed", "cancelled"].includes(text(task.properties.status)),
  );
  const deadline = (task: Entity) => Date.parse(text(task.properties.taskDeadline));
  const overdue = active.filter((task) => Number.isFinite(deadline(task)) && deadline(task) < now);
  builder
    .facts(
      "Available task counts",
      [
        ["Total", tasks.length],
        ...statuses.map(
          (status) =>
            [
              label(status),
              tasks.filter((task) => task.properties.status === status).length,
            ] as const,
        ),
        ["Overdue", overdue.length],
      ],
      "calculated",
    )
    .table(
      "Active work",
      ["Task", "Status", "Owner", "Next action"],
      active
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((task) => [
          task.label,
          task.properties.status,
          task.properties.taskOwner ?? task.properties.owner,
          task.properties.nextAction,
        ]),
    )
    .table(
      "Deadlines",
      ["Task", "Deadline", "State"],
      active
        .filter((task) => Number.isFinite(deadline(task)))
        .sort((a, b) => deadline(a) - deadline(b) || a.id.localeCompare(b.id))
        .map((task) => [
          task.label,
          task.properties.taskDeadline,
          deadline(task) < now ? "Overdue" : "Upcoming",
        ]),
      "calculated",
    )
    .notice(
      "Queue counts and lists cover task records available in this model. Missing or partial sources can reduce coverage.",
    );
}

function safe(
  builder: ContentBuilder,
  kind: string,
  object: Record<string, unknown>,
  body: string,
): void {
  switch (kind) {
    case "safe_objective":
      builder
        .fields("Objective", object, [
          "kind",
          "commitment",
          "plannedBusinessValue",
          "actualBusinessValue",
        ])
        .fields("Recorded metric", record(object.metric), [
          "target",
          "actual",
          "baseline",
          "unit",
          "direction",
        ])
        .fields("Assessment", record(object.assessment), ["by", "observedAt"])
        .markdown("Assessment note", at(object, "assessment.note"));
      break;
    case "safe_observation":
      builder
        .fields("Observation", object, ["measuredValue", "observedAt", "author"])
        .fields("Target at observation time", record(object.target), ["value", "unit", "direction"])
        .markdown("Observation note", object.note);
      break;
    case "safe_risk":
      builder
        .fields("Risk", object, ["roam", "owner"])
        .markdown("Decision", object.decision)
        .markdown("Mitigation", object.mitigation);
      break;
    case "safe_pi":
    case "safe_iteration":
      builder.fields("Planning interval", object, [
        ["startsOn", "Start"],
        ["endsOn", "Finish"],
        "mode",
      ]);
      break;
    case "safe_assignment": {
      builder.fields("Estimate", record(object.estimate), ["value", "unit"]);
      const wsjf = record(object.wsjf);
      builder.fields("WSJF inputs", wsjf, [
        "cohort",
        "businessValue",
        "timeCriticality",
        "riskReductionOpportunityEnablement",
        "jobSize",
      ]);
      const values = [
        wsjf.businessValue,
        wsjf.timeCriticality,
        wsjf.riskReductionOpportunityEnablement,
        wsjf.jobSize,
      ];
      if (
        values.every((value) => typeof value === "number" && Number.isFinite(value)) &&
        Number(wsjf.jobSize) > 0
      ) {
        const score =
          (Number(wsjf.businessValue) +
            Number(wsjf.timeCriticality) +
            Number(wsjf.riskReductionOpportunityEnablement)) /
          Number(wsjf.jobSize);
        if (Number.isFinite(score))
          builder.facts(
            "Calculated priority",
            [
              ["WSJF", score],
              ["Comparison cohort", wsjf.cohort],
            ],
            "calculated",
          );
      } else if (Object.keys(wsjf).length)
        builder.notice("WSJF is incomplete. Missing inputs remain unknown.");
      break;
    }
    case "safe_value_stream":
      builder.fields("Value stream", object, ["kind"]);
      break;
  }
  nativeBody(builder, object, body);
}

/** Native templates select schema-owned fields; arbitrary metadata and claim tokens are excluded. */
export function nativeEmbeddedContent(
  context: EmbeddedContentContext,
): EmbeddedContent | undefined {
  const sourceType = text(context.entity.properties.sourceType);
  if (context.type.sourceKind !== "dot-local" && context.system !== "dot-local") return;
  if (sourceType !== "memory" && !definitions.has(sourceType)) return;
  const builder = new ContentBuilder();
  if (!context.source)
    return builder
      .notice("Source content is unavailable. Open its owning source to inspect it.")
      .build();
  const { object, body } = context.source;
  if (context.entity.properties.sourcePartial === true)
    builder.notice("This source is partial. Displayed fields may be incomplete.");
  if (sourceType === "memory") memory(builder, object, body);
  else if (sourceType === "work_item") workItem(builder, context, object, body);
  else if (sourceType === "task_queue") queue(builder, context, object, body);
  else if (sourceType.startsWith("safe_")) safe(builder, sourceType, object, body);
  else structree(builder, context, sourceType, object, body);
  relations(builder, context, sourceType, object);
  sourceEvidence(builder, object);
  return builder.build();
}
