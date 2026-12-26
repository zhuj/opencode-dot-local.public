import type { GModelElement } from "@eclipse-glsp/graph";
import type { GModelElementSchema, GModelRootSchema } from "@eclipse-glsp/protocol";
import type { DiagramDisplayOptions, ModelSnapshot, Profile } from "../contracts.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { projectView } from "../projections.js";
import type { OptimisticMark, OptimisticWorkingState } from "./optimistic-edits.js";
import { getDisplayOptions } from "./presentation-state.js";

/** The same notation projection as the server, with browser-only sync marks.
 * Unchanged schema children retain identity so the renderer can patch just the
 * changed objects instead of reconstructing the entire graph on every edit. */
export class WorkingGraph {
  private readonly projection = new DiagramProjectionCache();
  private readonly schemas = new WeakMap<GModelElement, GModelElementSchema>();
  private readonly marked = new Map<
    string,
    { base: GModelElementSchema; key: string; value: GModelElementSchema }
  >();
  private revision = 0;
  private base?: {
    document: ModelSnapshot["document"];
    profile: Profile;
    display: DiagramDisplayOptions;
    graph: ReturnType<typeof projectDiagram>;
  };

  constructor(private readonly viewId: string) {}

  project(
    snapshot: ModelSnapshot,
    profile: Profile,
    state?: Pick<OptimisticWorkingState, "generation" | "marks">,
  ): GModelRootSchema {
    const display = getDisplayOptions(snapshot.document.id);
    if (
      this.base?.document !== snapshot.document ||
      this.base.profile !== profile ||
      this.base.display !== display
    ) {
      const view = projectView(snapshot.document, profile, this.viewId);
      this.base = {
        document: snapshot.document,
        profile,
        display,
        graph: projectDiagram(snapshot, view, profile, this.projection, display),
      };
    }
    const graph = this.base.graph;
    const visible = new Set<string>();
    const children = graph.children.map((element) => {
      visible.add(element.id);
      const base = this.schema(element);
      const args = element.args;
      const occurrenceId = typeof args?.occurrenceId === "string" ? args.occurrenceId : "";
      const objectId = args?.entityId ?? args?.relationshipId;
      const occurrence = state?.marks.occurrences.get(this.viewId)?.get(occurrenceId);
      const object =
        typeof objectId === "string"
          ? args?.entityId !== undefined
            ? state?.marks.entities.get(objectId)
            : state?.marks.relationships.get(objectId)
          : undefined;
      const mark = stronger(occurrence, object);
      if (!mark) {
        this.marked.delete(element.id);
        return base;
      }
      const key = JSON.stringify([mark.status, mark.mutationIds, mark.message]);
      const previous = this.marked.get(element.id);
      if (previous?.base === base && previous.key === key) return previous.value;
      const value = {
        ...base,
        args: {
          ...args,
          syncState: mark.status,
          syncMessage: mark.message ?? "",
          syncMutations: mark.mutationIds.length,
        },
      };
      this.marked.set(element.id, { base, key, value });
      return value;
    });
    for (const id of this.marked.keys()) if (!visible.has(id)) this.marked.delete(id);
    return {
      id: graph.id,
      type: graph.type,
      revision: ++this.revision,
      children,
      args: {
        ...graph.args,
        domainRevision: snapshot.document.revision,
        checksum: snapshot.checksum,
        ...(snapshot.projectionGeneration === undefined
          ? {}
          : { projectionGeneration: snapshot.projectionGeneration }),
        ...(snapshot.projectionEpoch === undefined
          ? {}
          : { projectionEpoch: snapshot.projectionEpoch }),
        localGeneration: state?.generation ?? 0,
      },
    } as GModelRootSchema;
  }

  private schema(element: GModelElement): GModelElementSchema {
    const cached = this.schemas.get(element);
    if (cached) return cached;
    // The server model has parent backreferences; the wire schema is acyclic.
    const { parent: _parent, children, ...properties } = element;
    const schema = { ...properties, children: children.map((child) => this.schema(child)) };
    this.schemas.set(element, schema);
    return schema;
  }
}

const priorities: Record<OptimisticMark["status"], number> = {
  queued: 0,
  sending: 1,
  uncertain: 2,
  blocked: 3,
  conflict: 4,
  failed: 5,
};
function stronger(a?: OptimisticMark, b?: OptimisticMark): OptimisticMark | undefined {
  return !a ? b : !b ? a : priorities[a.status] >= priorities[b.status] ? a : b;
}
