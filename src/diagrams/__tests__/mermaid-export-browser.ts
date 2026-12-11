import { renderMermaidExport } from "../client/mermaid-export-runtime.js";
import { openMermaidExport } from "../client/mermaid-export-ui.js";
import { compileMermaidExport } from "../export/compiler.js";
import type { MermaidTarget } from "../export/contracts.js";
import { projectView } from "../projections.js";
import { mermaidFixtures, sequenceFragmentFixture } from "./mermaid-export-fixtures.js";

Object.assign(globalThis, {
  runMermaidFixtures: async () => {
    const reports = [];
    for (const [target, fixture] of [
      ...Object.entries(mermaidFixtures()),
      ["sequence", sequenceFragmentFixture()] as const,
    ]) {
      const result = compileMermaidExport(fixture.snapshot, fixture.profile, {
        source: { kind: "model" },
        representation: target as MermaidTarget,
        targetProfileId: "local-12.4.1",
        includeProperties: true,
      });
      const rendered = await renderMermaidExport(result);
      reports.push({
        target,
        emitted: result.artifacts.find((artifact) => artifact.target)?.target,
        verification: rendered.result.verification,
        diagnostics: rendered.result.diagnostics.filter((item) => item.severity !== "info"),
        previews: rendered.previews.size,
        unsafeMarkup: [...rendered.previews.values()].some((svg) =>
          /<script\b|onload=|onclick=/i.test(svg),
        ),
      });
    }
    return reports;
  },
  openMermaidFixtureUI: () => {
    const fixture = mermaidFixtures().flowchart,
      projection = projectView(fixture.snapshot.document, fixture.profile, "@all");
    void openMermaidExport({
      snapshot: () => fixture.snapshot,
      profile: () => fixture.profile,
      projection: () => projection,
      selection: () => [],
      sync: () => ({ status: "pending", pendingChangeCount: 1 }),
    });
  },
});
