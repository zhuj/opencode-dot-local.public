import type { Bounds, EdgeOverlap, Point } from "./contracts.js";
import { portOutward } from "./port-geometry.js";
import type { SchematicEndpointWork } from "./schematic-endpoints.js";
import { SchematicSpatialIndex } from "./schematic-geometry.js";
import { schematicOverlapBounds, schematicSegmentOverlap } from "./schematic-sharing.js";

interface ReservedTerminalSegment extends Bounds {
  owner: SchematicEndpointWork;
  endpointEnd: "source" | "target";
  extension: boolean;
  start: Point;
  end: Point;
}

/** Reserve every endpoint once; the current edge keeps its own short departure open. */
export class SchematicTerminalReservations {
  private readonly paths: Point[][] = [];
  private readonly pathOwners: { owner: SchematicEndpointWork; end: "source" | "target" }[] = [];
  private readonly offsets = new Map<SchematicEndpointWork, number>();
  private readonly index = new SchematicSpatialIndex<ReservedTerminalSegment>(512);
  private readonly keys = new Map<SchematicEndpointWork, { source: string; target: string }>();
  constructor(
    work: readonly SchematicEndpointWork[],
    sharedKey?: (item: SchematicEndpointWork, end: "source" | "target") => string,
    private readonly commonNodeFans: EdgeOverlap = "none",
  ) {
    if (sharedKey)
      for (const item of work)
        this.keys.set(item, {
          source: sharedKey(item, "source"),
          target: sharedKey(item, "target"),
        });
    for (const item of work) {
      this.offsets.set(item, this.paths.length);
      for (const endpointEnd of ["source", "target"] as const) {
        const endpoint = item[endpointEnd];
        const normal = portOutward(endpoint.side);
        const path = [
          ...endpoint.lead,
          { x: endpoint.stub.x + normal.x * 6, y: endpoint.stub.y + normal.y * 6 },
        ];
        this.paths.push(path);
        this.pathOwners.push({ owner: item, end: endpointEnd });
        for (let index = 1; index < path.length; index++) {
          const start = path[index - 1],
            end = path[index];
          this.index.add({
            ...schematicOverlapBounds(start, end),
            owner: item,
            endpointEnd,
            extension: index === path.length - 1,
            start,
            end,
          });
        }
      }
    }
  }
  private shared(
    a: SchematicEndpointWork,
    b: SchematicEndpointWork,
    end: "source" | "target",
  ): boolean {
    if (
      this.commonNodeFans === "all" ||
      (this.commonNodeFans === "by-type" && a.edge.relationship.type === b.edge.relationship.type)
    )
      return b[end].nodeId === a.source.nodeId || b[end].nodeId === a.target.nodeId;
    const first = this.keys.get(a)?.[end],
      second = this.keys.get(b)?.[end];
    return first !== undefined && second !== undefined && first === second;
  }
  pathsFor(current: SchematicEndpointWork): Point[][] {
    const paths = this.paths.slice(),
      offset = this.offsets.get(current);
    if (this.commonNodeFans !== "none")
      for (const [index, { owner, end }] of this.pathOwners.entries())
        if (this.shared(current, owner, end)) paths[index] = [];
    if (offset !== undefined) {
      paths[offset] = current.source.lead;
      paths[offset + 1] = current.target.lead;
    }
    return paths;
  }
  overlaps(core: readonly Point[], current: SchematicEndpointWork): boolean {
    for (let index = 1; index < core.length; index++) {
      const start = core[index - 1],
        end = core[index];
      for (const entry of this.index.query(schematicOverlapBounds(start, end))) {
        if (
          (entry.owner === current && entry.extension) ||
          (entry.owner !== current && this.shared(current, entry.owner, entry.endpointEnd))
        )
          continue;
        if (schematicSegmentOverlap(start, end, entry.start, entry.end)) return true;
      }
    }
    return false;
  }
}
