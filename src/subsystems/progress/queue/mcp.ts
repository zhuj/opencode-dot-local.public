import type { McpServer } from "@modelcontextprotocol/server";
import type { Schema } from "effect";
import { createMcpToolContext, type McpToolOptions } from "../../../lib/mcp-tool-context.ts";
import type { ObjectMutationResult } from "../../../lib/mutation-types.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { getWorkflowHostContext, workflowToolServer } from "../../workflows/workflow-profiles.ts";
import { isTasksAvailable } from "../registry.ts";
import { configureTaskProjectRoot } from "./membership.ts";
import {
  createTask,
  createTaskQueue,
  mutateTaskChecklist,
  mutateTaskRelation,
  transitionTask,
  updateTask,
  updateTaskQueue,
} from "./mutations.ts";
import { getTask, inspectTaskReadiness, queryTasks, taskTree } from "./reads.ts";
import {
  TaskChecklistRequestSchema,
  TaskCreateRequestSchema,
  TaskGetRequestSchema,
  TaskQueryRequestSchema,
  TaskQueueCreateRequestSchema,
  TaskQueueUpdateRequestSchema,
  TaskReadyRequestSchema,
  TaskRelationRequestSchema,
  TaskTransitionRequestSchema,
  TaskTreeRequestSchema,
  TaskUpdateRequestSchema,
} from "./requests.ts";

export interface TasksToolOptions extends McpToolOptions {
  /** Trusted host configuration, never an LLM-selected filesystem root. */
  readonly projectRoot?: string;
}

/** Task intent tools compose existing projects, source storage, workflow claims and verification. */
export function registerTasksTools(
  server: McpServer,
  facade: ObjectFacade,
  options: TasksToolOptions = {},
): void {
  if (!isTasksAvailable(facade)) return;
  const tools = workflowToolServer(server, facade);
  const { input, toolResult, encodeStored } = createMcpToolContext(facade, options);
  const readOptions = {
    projectRoot:
      options.projectRoot ?? getWorkflowHostContext(facade)?.projectRoot ?? process.cwd(),
  };
  configureTaskProjectRoot(facade, readOptions.projectRoot);
  // Mutations echo the stored source; strip the claim bearer like the read surface does.
  const redactClaim = (encoded: Record<string, unknown>): Record<string, unknown> => {
    const object = encoded.object;
    if (object === null || typeof object !== "object") return encoded;
    const claim = (object as Record<string, unknown>).claim;
    if (claim === null || typeof claim !== "object" || !("token" in claim)) return encoded;
    const { token: _token, ...rest } = claim as Record<string, unknown>;
    return { ...encoded, object: { ...(object as Record<string, unknown>), claim: rest } };
  };
  const output = (mutation: ObjectMutationResult): Record<string, unknown> => ({
    receipt: mutation.receipt,
    result:
      "deleted" in mutation.result ? mutation.result : redactClaim(encodeStored(mutation.result)),
  });
  const register = <S extends Schema.ConstraintDecoder<object>>(
    name: string,
    schema: S,
    description: string,
    readOnly: boolean,
    run: (args: S["Type"], signal?: AbortSignal) => Promise<Record<string, unknown>>,
    destructive = !readOnly,
  ) =>
    tools.registerTool(
      name,
      {
        description,
        inputSchema: input.schema(schema),
        annotations: {
          readOnlyHint: readOnly,
          destructiveHint: destructive,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      (args, context) => toolResult(args, () => run(args, context.mcpReq.signal)),
    );

  register(
    "tasks_queue_create",
    TaskQueueCreateRequestSchema,
    "Create an active task queue owned by one existing project. Required requestId makes retries return the original source and receipt. Optional name is a descriptive stable slug; otherwise the server derives an ID from requestId. Project ownership is immutable. Returns receipt and encoded task_queue source, including checksum.",
    false,
    async (args, signal) => output(await createTaskQueue(facade, args, signal)),
    false,
  );
  register(
    "tasks_queue_update",
    TaskQueueUpdateRequestSchema,
    "Revise queue title/description or archive/unarchive it with requestId, latest expectedChecksum and explanatory note. Omitted fields are preserved; description:'' clears it. Archiving requires a complete source observation with no open member tasks. Project ownership cannot change. Returns receipt and encoded source.",
    false,
    async (args, signal) => output(await updateTaskQueue(facade, args, signal)),
  );
  register(
    "tasks_create",
    TaskCreateRequestSchema,
    "Create a planned task in an active project queue using the existing work_item source and workflow engine. Required requestId is retry-safe; optional name sets the stable slug. Defaults: kind task, pending verification, null scheduling/start/completion dates, no parent, empty checklists/relations, required stages. description is also the intended outcome; body accepts Markdown. Stages use stable IDs; DoD uses existing identified acceptance criteria and criterion-scoped verification. Parent must be in the same queue; dependencies and finish prerequisites must be tasks in the same project. Empty DoD is allowed for planning but cannot pass completion. Returns receipt and encoded work_item source with checksum.",
    false,
    async (args, signal) => output(await createTask(facade, args, signal)),
    false,
  );
  register(
    "tasks_get",
    TaskGetRequestSchema,
    "Read one task with source checksum/path, project/queue context, typed relations, dates, stage checklist and DoD criteria with verification guidance. Use tasks_ready or progress_verification to assess current evidence. Body is omitted by default; includeBody returns bounded Markdown with explicit truncation. Partial, ambiguous or missing source findings remain explicit. Does not activate work or run checks.",
    true,
    (args, signal) => getTask(facade, args, readOptions, signal),
  );
  register(
    "tasks_query",
    TaskQueryRequestSchema,
    "Discover tasks using intersected project, queue, parent, exact status/kind/owner and overdue filters. parentId:null selects top-level tasks. Results are deterministic and paged after filtering: limit 50 default/200 max, offset 0 default/20000 max. Source scan defaults to 20000 and may be lowered with maxScan. complete/total/issues report observed coverage; total:null means incomplete and an empty page never proves absence then. Read-only non-transactional source observation.",
    true,
    (args, signal) => queryTasks(facade, args, readOptions, signal),
  );
  register(
    "tasks_tree",
    TaskTreeRequestSchema,
    "Read a bounded project/queue/task hierarchy and explicit typed edges. Optionally select at most one root: projectId, queueId or task id. Defaults depth 5 and limit 200; maximum depth 20 and nodes 2000. maxScan can lower the 20000-source ceiling. Returns nodes/edges/roots plus limits, truncation, coverage and integrity findings. Incomplete or hidden subtrees are not inferred closed. Does not update parent status.",
    true,
    (args, signal) => taskTree(facade, args, readOptions, signal),
  );
  register(
    "tasks_ready",
    TaskReadyRequestSchema,
    "Assess whether a task can start or finish from current sources and declared evidence. Reports ready/blocked/indeterminate separately for start and finish, with explicit reasons. Checks queue/project membership, scheduling, gating task prerequisites, open children, required stages and current DoD evidence. maxScan defaults to the 20000-source ceiling. Informational relates edges never gate work; cancellation is not verified completion. Does not transition, execute tests or grant owner acceptance.",
    true,
    (args, signal) => inspectTaskReadiness(facade, args, readOptions, signal),
  );
  register(
    "tasks_update",
    TaskUpdateRequestSchema,
    "Revise task metadata with requestId, current expectedChecksum and note; supply claimToken when claimed. Supports title, description/outcome, body, kind, deadline, scheduledAt, owner, parentId and nextAction. Omitted fields are preserved; null clears owner/date/parent, body:'' clears Markdown. Queue is immutable; parent must stay in that queue. Every change appends a checkpoint. Use tasks_transition for status, tasks_checklist for stages/DoD and tasks_relation for typed edges. Returns receipt and encoded source.",
    false,
    async (args, signal) => output(await updateTask(facade, args, signal)),
  );
  register(
    "tasks_transition",
    TaskTransitionRequestSchema,
    "Transition a queued task, not standalone work (progress_update) or a file-backed log (progress_files_transition); those tools apply only when exposed for the matching owner. For activation or completion, first use tasks_get and tasks_ready to inspect current state and evidence. Supply requestId, current expectedChecksum, note and optional claimToken. Statuses: planned/active/paused/blocked/completed/cancelled. Server owns startedAt/completedAt and appends a checkpoint; reopen clears completedAt while preserving the first start. Blocked requires explicit blockers and a next action; leaving blocked clears blockers unless explicitly supplied. Activation and completion use current source gates. Completion requires supported prerequisites, closed children, required stages done and nonempty current verified DoD; it never checks off a parent. Cancellation is explicit and is not passing evidence. Returns receipt and encoded source.",
    false,
    async (args, signal) => output(await transitionTask(facade, args, signal)),
  );
  register(
    "tasks_checklist",
    TaskChecklistRequestSchema,
    "Edit list stages or dod with requestId, current expectedChecksum, note and optional claimToken. add requires entryId/text (stage required defaults true); revise requires entryId and text and/or stage required; remove requires entryId; reorder requires the complete order array. Stage set-status requires entryId/status; done needs explicit evidence, blocked/skipped use note. Changing stage text/required resets pending and clears previous evidence. DoD status is derived, so set-status is rejected: record scoped evidence with progress_record_verification and assess with progress_verification. DoD edits preserve verification history and update canonical acceptance revisions. Every edit checkpoints; returns receipt and encoded source.",
    false,
    async (args, signal) => output(await mutateTaskChecklist(facade, args, signal)),
  );
  register(
    "tasks_relation",
    TaskRelationRequestSchema,
    "Add/remove one outgoing typed task relation with requestId, current expectedChecksum, note, targetId and optional claimToken. is-blocked-by means this task waits to start for target's supported completion; requires-to-finish gates finishing; relates is informational. Cross-queue targets are allowed only within the same project. Self-links and gating cycles fail. Only the source is modified, with an appended checkpoint; inverse relationships are derived from source reads. Returns receipt and encoded source.",
    false,
    async (args, signal) => output(await mutateTaskRelation(facade, args, signal)),
  );
}
