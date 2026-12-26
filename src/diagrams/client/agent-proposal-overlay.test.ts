import { expect, test } from "bun:test";
import type {
  AgentOverlayScene,
  AgentProposalOverlay,
} from "../agent/proposal-overlay-contracts.js";
import { proposalOverlayBounds, proposalOverlaySourceStatus } from "./agent-proposal-overlay.js";

function payload(): AgentProposalOverlay {
  return {
    proposalId: "proposal",
    modelId: "model",
    changeSetId: "prepared",
    state: "pending",
    reviewDigest: "a".repeat(64),
    capture: {
      version: 1,
      status: "ready",
      capturedAt: "2026-12-03T00:00:00Z",
      baseRevision: 1,
      baseChecksum: "b".repeat(64),
      proposedRevision: 2,
      proposedChecksum: "c".repeat(64),
      operationsDigest: "d".repeat(64),
      views: [],
      totalAffectedViews: 0,
      omittedViews: 0,
      notices: [],
    },
  };
}
test("a later source write is labeled as a different observation, never as the captured or committed result", () => {
  const value = payload();
  value.currentSource = {
    revision: 8,
    checksum: "8".repeat(64),
    observedAt: "2026-12-03T01:00:00Z",
  };
  expect(proposalOverlaySourceStatus(value)).toContain("revision 8 and differs from this capture");
  expect(proposalOverlaySourceStatus(value)).toContain("No source commit is confirmed");
  value.state = "outcome_unknown";
  expect(proposalOverlaySourceStatus(value)).toContain("not proof of committed changes");
  value.currentSource = {
    revision: 2,
    checksum: value.capture.proposedChecksum,
    observedAt: "2026-12-03T01:00:00Z",
  };
  expect(proposalOverlaySourceStatus(value)).toContain("matches proposed revision 2");
  expect(proposalOverlaySourceStatus(value)).toContain("not proof of committed changes");
});
test("removed and moved geometry expands the read-only bounds to include both old and proposed positions", () => {
  const scene: AgentOverlayScene = {
    nodes: [],
    edges: [],
    omittedNodes: 0,
    omittedEdges: 0,
    omittedChanges: 0,
    changes: [
      {
        kind: "node",
        id: "moved",
        action: "changed",
        fields: ["occurrence"],
        before: {
          id: "moved",
          sourceId: "entity",
          label: "Before",
          x: -500,
          y: -100,
          width: 100,
          height: 60,
        },
        after: {
          id: "moved",
          sourceId: "entity",
          label: "After",
          x: 2000,
          y: 500,
          width: 200,
          height: 80,
        },
      },
    ],
  };
  const bounds = proposalOverlayBounds(scene);
  expect(bounds.x).toBeLessThan(-500);
  expect(bounds.y).toBeLessThan(-100);
  expect(bounds.x + bounds.width).toBeGreaterThan(2200);
  expect(bounds.y + bounds.height).toBeGreaterThan(580);
});
