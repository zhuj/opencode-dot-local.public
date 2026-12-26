import type { LayoutDirection } from "../../../contracts.js";
import type { LayoutGroups } from "../../../layout-groups.js";
import type { LayoutFinding } from "../../../layout-review.js";
import type { TypedLayoutContext } from "../../../typed-layout/contracts.js";
import { archimateEdge, archimateKind, explicitDomains } from "./shared.js";

export function reviewPeers(
  context: TypedLayoutContext,
  geometry: { groups: LayoutGroups; direction: LayoutDirection },
  add: (
    severity: LayoutFinding["severity"],
    code: string,
    message: string,
    ...targets: string[]
  ) => void,
) {
  const { groups, direction } = geometry;
  const domains = explicitDomains(context);
  const peers = new Map<string, (typeof context.nodes)[number]>();
  const tracks = new Map<string, Map<number, string>>();
  for (const node of context.nodes) {
    const kind = archimateKind(node);
    if (!kind) continue;
    const target = `node:${node.id}`;
    const evidence = domains.get(node.id);
    const parents = groups.memberGroupIds.get(node.id) ?? [];
    if (
      ["role", "process", "function", "event", "service"].includes(kind) &&
      evidence?.size !== 1 &&
      !parents.some((id) => domains.get(id)?.size === 1) &&
      !/«[^»]+»/.test(node.entity.label)
    )
      add(
        "warning",
        "common-domain",
        "Domain is shared or unclear from recorded links. Check the band or show a specialization.",
        target,
      );
    if (groups.fixedGroupIds.has(node.id)) continue;
    const { x, y, width, height } = node.occurrence;
    const band = JSON.stringify([kind, parents, [...(evidence ?? [])].sort()]);
    const track = direction === "left" || direction === "right" ? y : x;
    const rows = tracks.get(band) ?? new Map<number, string>();
    if (!rows.has(track)) {
      const near = [...rows].find(([value]) => Math.abs(value - track) <= 6);
      if (near)
        add("info", "peer-alignment", "Check slight misalignment between peers.", near[1], target);
      rows.set(track, target);
      tracks.set(band, rows);
    }
    const key = JSON.stringify([band, track]);
    const peer = peers.get(key);
    if (!peer) peers.set(key, node);
    else if (peer.occurrence.width !== width || peer.occurrence.height !== height)
      add(
        "info",
        "peer-size",
        "Check whether same-level peers should have equal dimensions.",
        `node:${peer.id}`,
        target,
      );
  }
}

/** Suggest a preview, not a promise that the surrounding geometry allows it. */
export function suggestFixes(
  context: TypedLayoutContext,
  findings: LayoutFinding[],
  fixed: ReadonlySet<string>,
) {
  if (context.view.all) return;
  const nodes = new Map(context.nodes.map((node) => [node.id, archimateKind(node)]));
  const edges = new Map(context.edges.map((edge) => [edge.id, edge]));
  for (const finding of findings) {
    if (finding.protected) continue;
    const ids = finding.targets.map((key) => key.slice(5));
    if (finding.code === "peer-size") {
      finding.fix = { action: "size-peers", nodeIds: ids };
      continue;
    }
    const targets = ids.flatMap((id) => edges.get(id) ?? []);
    const nodeIds = [...new Set(targets.flatMap((edge) => [edge.source, edge.target]))];
    if (!nodeIds.length || nodeIds.some((id) => !nodes.get(id))) continue;
    if (["route-obstacle", "route-geometry", "shared-segment"].includes(finding.code))
      finding.fix = { action: "repair-connections", nodeIds };
    if (nodeIds.some((id) => fixed.has(`node:${id}`))) continue;
    if (finding.code === "crossing") finding.fix = { action: "reduce-crossings", nodeIds };
    if (finding.code === "sequence-direction" && archimateEdge(targets[0], "triggering"))
      finding.fix = { action: "straighten-path", nodeIds };
  }
}
