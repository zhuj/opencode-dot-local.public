export interface DiscoveryStep {
  readonly tool: string;
  readonly mode: "read" | "inspect" | "prepare" | "write" | "recover";
  readonly effect: string;
  readonly optional?: true;
  readonly requiresDurableWriter?: true;
}

interface DiscoveryIntent {
  readonly intent: string;
  readonly aliases?: readonly string[];
  readonly owner: string;
  readonly layer: "workflow" | "generic" | "domain";
  readonly steps: readonly DiscoveryStep[];
  readonly alternatives?: readonly DiscoveryStep[];
  readonly constraints?: readonly string[];
}

function step(
  tool: string,
  effect: string,
  mode: DiscoveryStep["mode"] = "inspect",
): DiscoveryStep {
  return { tool, mode, effect };
}

function durableWrite(tool: string, effect: string): DiscoveryStep {
  return { ...step(tool, effect, "write"), requiresDurableWriter: true };
}

const task = step("tasks_get", "Read the queued task, checksum, stages and DoD.", "read");
const taskReady = step("tasks_ready", "Assess current finish gates without running checks.");
const verification = step(
  "progress_verification",
  "Inspect criterion-scoped evidence and freshness.",
);
const progress = step(
  "progress_resume",
  "Read standalone objective, checkpoints and blockers.",
  "read",
);
const fileProgress = step(
  "progress_files_read",
  "Read the file record and its lifecycle state.",
  "read",
);
const recall = step("memory_recall", "Search bounded native sources for existing memory.", "read");
const memory = step("memory_get", "Read the complete native memory record and checksum.", "read");
const fileMemory = step("memory_files_read", "Read the file-backed record by identity.", "read");
const definitions = step("objects_definitions", "Inspect the exact schema for one native type.");
const schema = step(
  "structree_schema",
  "Inspect the qualified owner schema and x-structree slots.",
);
const object = step(
  "objects_get",
  "Read the native object by type and ID (value at object.<field>).",
  "read",
);
const qualified = step(
  "structree_get",
  "Read the selected source (value at source.object.<field>).",
  "read",
);
const inventory = step(
  "objects_list",
  "Page native source objects and inspect completeness.",
  "read",
);
const receipt = step(
  "diagram_get_change_receipt",
  "Look up the original requestId; null does not prove rollback.",
  "recover",
);

/** Exact, bounded exemplars. Registration, runtime and profile policy remain server-owned. */
export const discoveryIntents: readonly DiscoveryIntent[] = [
  {
    intent: "complete a task",
    aliases: ["complete task", "finish a task", "finish task", "mark task complete"],
    owner: "tasks",
    layer: "workflow",
    steps: [
      task,
      {
        ...durableWrite("tasks_checklist", "Update an applicable stage with explicit evidence."),
        optional: true,
      },
      taskReady,
      durableWrite("tasks_transition", "Request completed only when ready and authorized."),
    ],
    alternatives: [
      verification,
      durableWrite(
        "progress_record_verification",
        "Record actual scoped evidence when authorized; this does not run checks.",
      ),
    ],
    constraints: [
      "Required stages, prerequisites, children and current DoD evidence must pass; never infer acceptance.",
      "Use the latest expectedChecksum, current claimToken if claimed, note and requestId. Re-read after checklist edits; replay only identical requests.",
    ],
  },
  {
    intent: "resume a task",
    aliases: ["read task", "resume task", "inspect task readiness"],
    owner: "tasks",
    layer: "workflow",
    steps: [task, taskReady],
  },
  {
    intent: "find queued tasks",
    aliases: ["list tasks", "find tasks"],
    owner: "tasks",
    layer: "workflow",
    steps: [
      step(
        "tasks_query",
        "Filter by queue/project, status or owner; check source coverage.",
        "read",
      ),
    ],
  },
  {
    intent: "resume standalone progress",
    aliases: ["resume progress", "read standalone work"],
    owner: "progress",
    layer: "workflow",
    steps: [progress],
  },
  {
    intent: "update standalone progress",
    aliases: ["update progress", "checkpoint standalone work"],
    owner: "progress",
    layer: "workflow",
    steps: [
      progress,
      durableWrite("progress_update", "Change the standalone work item or append a checkpoint."),
    ],
    alternatives: [verification],
    constraints: [
      "Use the latest checksum and claimToken if claimed. Supply requestId for enforced checksum and same-input replay. For a queued task use its task lifecycle, not this route.",
    ],
  },
  {
    intent: "read file progress",
    aliases: ["resume a progress log"],
    owner: "progress_files",
    layer: "workflow",
    steps: [fileProgress],
    constraints: ["A file record is separate from native work and its verification."],
  },
  {
    intent: "transition a progress log",
    aliases: ["update progress", "update file progress"],
    owner: "progress_files",
    layer: "workflow",
    steps: [
      fileProgress,
      step(
        "progress_files_transition",
        "Change the matching file lifecycle state, with a note.",
        "write",
      ),
    ],
    constraints: [
      "Use the current from state and unique ID; read the source after an uncertain outcome rather than repeating blindly.",
    ],
  },
  {
    intent: "create a progress log",
    aliases: ["create file progress"],
    owner: "progress_files",
    layer: "workflow",
    steps: [
      step(
        "progress_files_create",
        "Create a separate file-backed log and update routing.",
        "write",
      ),
    ],
    constraints: [
      "Verify the returned path; incomplete routing is not a reason to recreate the file.",
    ],
  },
  {
    intent: "recall memory",
    aliases: ["find memory", "search native memory"],
    owner: "memory",
    layer: "workflow",
    steps: [recall],
    alternatives: [
      step("memory_context", "Read one native source page with exact filters.", "read"),
    ],
  },
  {
    intent: "remember a lesson",
    aliases: ["remember memory", "create native memory", "store a lesson"],
    owner: "memory",
    layer: "workflow",
    steps: [
      recall,
      step(
        "memory_remember",
        "Create a native draft by default without merging candidates.",
        "write",
      ),
    ],
    constraints: [
      "Review possible duplicates before creating. Record applicability and evidence, not secrets; do not infer approval or blindly retry creation.",
    ],
  },
  {
    intent: "revise memory",
    aliases: ["update native memory", "revise a lesson"],
    owner: "memory",
    layer: "workflow",
    steps: [
      memory,
      step("memory_revise", "Revise the native record while preserving omitted content.", "write"),
    ],
    constraints: [
      "Use a current checksum and a complete identity-verified record. Enforcement follows host policy. Re-read on conflict and preserve assertion history.",
    ],
  },
  {
    intent: "read file memory",
    aliases: ["read memory file"],
    owner: "memory_files",
    layer: "workflow",
    steps: [fileMemory],
  },
  {
    intent: "create file memory",
    aliases: ["create a memory file", "remember in files"],
    owner: "memory_files",
    layer: "workflow",
    steps: [
      step("memory_files_create", "Create a separate entry at a category-qualified path.", "write"),
    ],
    constraints: [
      "Requires one known category in the path. Inspect the source before retrying an uncertain write; routing refresh is separate from creation.",
    ],
  },
  {
    intent: "read an object",
    aliases: ["get object", "read object", "read native object"],
    owner: "objects",
    layer: "generic",
    steps: [object],
    alternatives: [inventory],
  },
  {
    intent: "read multiple objects",
    aliases: ["batch get objects", "read objects by id"],
    owner: "objects",
    layer: "generic",
    steps: [
      step(
        "objects_get_many",
        "Read 1–25 known type/ID addresses in order; qualified sources must be mounted.",
        "read",
      ),
    ],
    constraints: [
      'Use fields for a slice, not replacement data. With format:"normalized", results are under data.',
      "This is not a transactional snapshot. A failed item fails the batch; if too large, request fewer items or fields.",
    ],
  },
  {
    intent: "list objects",
    aliases: ["browse objects", "enumerate native objects"],
    owner: "objects",
    layer: "generic",
    steps: [inventory],
  },
  {
    intent: "search objects",
    aliases: ["find objects", "search native objects"],
    owner: "objects",
    layer: "generic",
    steps: [
      step(
        "objects_search",
        "Look for text candidates; use fulltext unless semantic readiness is established.",
        "read",
      ),
    ],
    alternatives: [inventory],
    constraints: [
      "Search is not exhaustive; inspect coverage and verify selected evidence with a source read.",
    ],
  },
  {
    intent: "read object attribute",
    aliases: ["inspect object field", "get object field"],
    owner: "objects",
    layer: "generic",
    steps: [definitions, object],
  },
  {
    intent: "read qualified object attribute",
    aliases: ["read object attribute", "inspect named slot", "read structree field"],
    owner: "structree",
    layer: "generic",
    steps: [schema, qualified],
    constraints: [
      "Supply storageId when sources are ambiguous. Read named relations from x-structree slots; views are not the owner.",
    ],
  },
  {
    intent: "guarded object update",
    aliases: ["replace native object", "update an object"],
    owner: "objects",
    layer: "generic",
    steps: [
      definitions,
      object,
      durableWrite(
        "objects_write",
        "Replace the full native object and explicit body with current checksum and requestId.",
      ),
    ],
    constraints: [
      "For deliberate full replacement only; preserve required fields and intended body. Never bypass task, memory or other owner workflows. On conflict re-read; replay only identical requests.",
    ],
  },
  {
    intent: "patch a qualified object",
    aliases: ["guarded structree patch"],
    owner: "structree",
    layer: "generic",
    steps: [
      schema,
      qualified,
      step("structree_patch", "Patch explicit fields with the current checksum.", "write"),
    ],
    constraints: [
      "Owner validation still applies. Re-read after conflict or uncertain response; do not assume a replay receipt.",
      "Authored node/edge files use mounted model storage. Patching native objects requires their native writer; this route does not establish its readiness.",
    ],
  },
  {
    intent: "edit a diagram",
    aliases: ["prepare diagram changes", "change a diagram"],
    owner: "diagrams",
    layer: "domain",
    steps: [
      step("diagram_get_model", "Read the model's current revision and checksum.", "read"),
      step("diagram_get_operation_schema", "Inspect just the proposed kinds and schema sections."),
      step(
        "diagram_preview_changes",
        "Validate and prepare the exact batch with prepare:true; no source commit.",
        "prepare",
      ),
      step(
        "diagram_apply_changes",
        "Commit the reviewed changeSetId with requestId when authorized.",
        "write",
      ),
    ],
    alternatives: [receipt],
    constraints: [
      "Preview does not reserve the base. If stale, re-read and review a new preview. On uncertain apply, resolve the original receipt before retrying.",
      "Presentation-only changes use mounted model storage. For a native source mutation, check that writer and its guards separately; this route does not establish readiness for it.",
    ],
  },
  {
    intent: "recover diagram receipt",
    aliases: ["check diagram change receipt"],
    owner: "diagrams",
    layer: "domain",
    steps: [receipt],
  },
  {
    intent: "review a saved view",
    owner: "diagrams",
    layer: "domain",
    steps: [
      step(
        "diagram_resolve_view",
        "Resolve the exact modelId/viewId in text form. Record revision/checksum and compare visible and hidden occurrence counts.",
        "read",
      ),
      step(
        "diagram_review_layout",
        "Review geometry for that view. Match revision/checksum and check report completeness and omitted findings.",
      ),
    ],
    constraints: [
      "If the revision or checksum changes, resolve the saved view again before comparing results. The layout report is advisory geometry review, not schema or domain validation.",
    ],
  },
  {
    intent: "export a saved view",
    owner: "diagrams",
    layer: "domain",
    steps: [
      step(
        "diagram_get_svg_capabilities",
        "Check published SVG renderers, occurrence scopes and output limits first.",
      ),
      step(
        "diagram_resolve_view",
        "Resolve the exact confirmed modelId/viewId in text form and record its revision/checksum.",
        "read",
      ),
      step(
        "diagram_export_svg",
        "Export that confirmed view. Check the manifest identity, revision/checksum, scope, completeness and diagnostic warnings before using the artifact.",
        "read",
      ),
    ],
    constraints: [
      "Resolve again if the manifest token changed. A blocked export returns no artifact; a complete artifact describes its selected scope, not browser editor parity.",
      "For server graph SVG with requested Structree Markdown, check SVG_STRUCTREE_MARKDOWN_UNSUPPORTED. A complete artifact can still omit requested Markdown; this warning does not establish whether source bodies exist.",
    ],
  },
  {
    intent: "validate a schedule",
    aliases: ["validate plan dates", "check planning readiness"],
    owner: "planning",
    layer: "domain",
    steps: [
      step(
        "diagram_planning_validate",
        "Check authored date conflicts, scope coverage and synchronization; no schedule solver.",
        "inspect",
      ),
    ],
  },
  {
    intent: "read a pi board",
    aliases: ["read pi board", "inspect pi planning"],
    owner: "safe",
    layer: "domain",
    steps: [
      step("safe_pi_board", "Read canonical placements, objectives and findings for a PI.", "read"),
    ],
    alternatives: [step("safe_validate", "Check typed links and unresolved or incomplete scope.")],
  },
  {
    intent: "query semantic statements",
    aliases: ["query statements", "inspect semantic assertions"],
    owner: "semantic",
    layer: "generic",
    steps: [
      step("semantic_catalog", "Discover scoped types and predicates."),
      step("semantic_query", "Query asserted facts with provenance and completeness.", "read"),
    ],
    alternatives: [
      step("semantic_validate", "Check endpoint resolution without changing sources."),
    ],
  },
  {
    intent: "check requirement coverage",
    aliases: ["check project coverage", "inspect requirement coverage"],
    owner: "intent",
    layer: "workflow",
    steps: [
      step(
        "context_bundle",
        "Read a projectId with includeIntent:true to inspect explicit criterion coverage.",
      ),
    ],
    alternatives: [verification],
    constraints: [
      "Typed links and bounded observations alone do not prove verification or acceptance.",
    ],
  },
  {
    intent: "inspect change impact",
    aliases: ["preview project intent change"],
    owner: "intent",
    layer: "workflow",
    steps: [
      step(
        "change_preview",
        "Inspect bounded declared impact against selected source checksums without applying changes.",
      ),
    ],
    constraints: [
      "Coverage and impact are not exhaustive; inspect findings before proposing any write.",
    ],
  },
];
