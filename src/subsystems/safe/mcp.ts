import type { McpServer } from "@modelcontextprotocol/server";
import type { Schema } from "effect";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { workflowToolServer } from "../workflows/workflow-profiles.ts";
import { recordSafeObservation } from "./observations.ts";
import {
  rankSafeWsjf,
  readSafeContext,
  readSafeOutcomeHistory,
  readSafePiBoard,
  SafeContextRequestSchema,
  SafeOutcomeHistoryRequestSchema,
  SafePiBoardRequestSchema,
  SafeValidateRequestSchema,
  SafeWsjfRequestSchema,
  validateSafe,
} from "./reads.ts";
import { isSafeAvailable } from "./registry.ts";
import { SafeRecordObservationRequestSchema } from "./schemas.ts";

export function registerSafeTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & { readonly strictReadOnly?: boolean } = {},
): void {
  if (!isSafeAvailable(facade)) return;
  const tools = workflowToolServer(server, facade);
  const { encodeStored, input, toolResult } = createMcpToolContext(facade, options);
  function read<S extends Schema.ConstraintDecoder<object>>(
    name: string,
    schema: S,
    description: string,
    run: (
      facade: ObjectFacade,
      request: S["Type"],
      signal?: AbortSignal,
    ) => Promise<Record<string, unknown>>,
  ) {
    tools.registerTool(
      name,
      {
        description,
        inputSchema: input.schema(schema),
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      (args, context) => toolResult(args, () => run(facade, args, context.mcpReq.signal)),
    );
  }
  read(
    "safe_context",
    SafeContextRequestSchema,
    "Read the observed SAFe planning records for one existing project, including portfolio, value streams, ARTs, teams, PIs, outcomes, dated observations and placed work. Returns a bounded records page with source checksums, relationship findings and explicit observation coverage.",
    readSafeContext,
  );
  read(
    "safe_pi_board",
    SafePiBoardRequestSchema,
    "Read one PI's planning board with teams, iterations, objectives, outcomes, dated observations, risks and assignments. Work status and dependencies come from their canonical sources. Objective actuals and evidence counts are authored information. Records and findings are bounded with explicit page and scan coverage.",
    readSafePiBoard,
  );
  read(
    "safe_outcome_history",
    SafeOutcomeHistoryRequestSchema,
    "Read one objective's dated outcome observations, newest first. Each reading includes its author, evidence citations, target snapshot and canonical follow-up work. The current plan and legacy assessment are also included. Records and findings are bounded with page and scan coverage.",
    readSafeOutcomeHistory,
  );
  read(
    "safe_wsjf",
    SafeWsjfRequestSchema,
    "Rank active PI assignments in one named comparable cohort by Weighted Shortest Job First. Complete scores are ordered by score and stable IDs. Missing scores are explicit; partial or invalid scope yields a provisional ranking. No priority or assignment is changed.",
    rankSafeWsjf,
  );
  read(
    "safe_validate",
    SafeValidateRequestSchema,
    "Check typed links, project and ART scope, PI and iteration consistency, outcome hierarchy and duplicate active placements. Optionally scope to a project or PI. Returns paged findings, source coverage, and true, false or null validity. Source files are not changed.",
    validateSafe,
  );
  if (!facade.mutate || options.strictReadOnly === true) return;
  tools.registerTool(
    "safe_record_observation",
    {
      description:
        "Append a dated observation to an active objective using its current checksum and planned metric. Supply an author, measured value, timezone-bearing observedAt and typed evidence citations. Optionally link existing canonical follow-up work items. The objective and earlier observations are preserved. Reuse the same requestId when retrying identical input.",
      inputSchema: input.schema(SafeRecordObservationRequestSchema),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args, context) =>
      toolResult(args, async () => {
        const { observation, receipt } = await recordSafeObservation(
          facade,
          args,
          context.mcpReq.signal,
        );
        return { observation: encodeStored(observation), receipt };
      }),
  );
}
