/**
 * UI/MCP guidance for the pinned upstream write guards. These annotations do
 * not replace the authoritative codecs or workflow checks on source writes.
 * See upstream lib/filesystem.ts, tasks/guards.ts and safe/observation-guard.ts.
 */
export interface SourceFieldGuidance {
  immutablePaths: string[];
  immutableReason: Record<string, string>;
  /** Stored fields maintained by native writes, excluded from authoring inputs. */
  managedPaths: string[];
  /** Native portable identifiers can be prefilled without changing their schema. */
  generateId: true;
  /** The native write path supplies these values when creating an omitted field. */
  inputDefaults: Record<string, unknown>;
  appendOnly?: boolean;
  bodyImmutable?: boolean;
  creation?: Record<string, unknown>;
}

export function sourceFieldGuidance(
  type: string,
  schema: Record<string, unknown>,
): SourceFieldGuidance {
  const managedPaths = ["createdAt", "updatedAt"];
  const inputDefaults = { retiredAt: null };
  const immutableReason: Record<string, string> = {
    id: "Choose this source identity at creation. It cannot change after saving.",
    createdAt: "The original creation timestamp is preserved after saving.",
  };
  if (type === "task_queue") {
    immutableReason["relations.project"] =
      "Choose the owning project at creation. Moving a saved queue requires a separate migration.";
  }
  if (type === "work_item") {
    immutableReason["task.queueId"] =
      "Choose the queue when creating a queued task. Saved queue membership cannot change.";
    return {
      immutablePaths: Object.keys(immutableReason),
      immutableReason,
      managedPaths,
      generateId: true,
      inputDefaults,
      creation: {
        allOf: [
          {
            if: { required: ["task"] },
            // biome-ignore lint/suspicious/noThenProperty: JSON Schema conditional keyword, not a thenable
            then: {
              required: ["acceptanceItems"],
              properties: {
                description: { type: "string", minLength: 1, pattern: "\\S" },
                status: { const: "planned" },
              },
            },
          },
        ],
      },
    };
  }
  if (type === "safe_observation") {
    // The upstream observation guard rejects every update, including Markdown
    // changes. Corrections are new records preserving the original evidence.
    const properties = schema.properties;
    if (properties && typeof properties === "object" && !Array.isArray(properties)) {
      for (const key of Object.keys(properties)) {
        immutableReason[key] =
          "An observation is append-only. Record a new observation to correct saved evidence.";
      }
    }
    return {
      immutablePaths: Object.keys(immutableReason),
      immutableReason,
      managedPaths,
      generateId: true,
      inputDefaults,
      appendOnly: true,
      bodyImmutable: true,
    };
  }
  return {
    immutablePaths: Object.keys(immutableReason),
    immutableReason,
    managedPaths,
    generateId: true,
    inputDefaults,
  };
}

/** Apply the discovered creation contract without restricting ordinary updates. */
export function sourceSchemaForCreation(schema: Record<string, unknown>): Record<string, unknown> {
  const metadata = schema["x-studio"];
  const creation =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>).creation
      : undefined;
  if (!creation || typeof creation !== "object" || Array.isArray(creation)) return schema;
  return { ...schema, allOf: [...(Array.isArray(schema.allOf) ? schema.allOf : []), creation] };
}
