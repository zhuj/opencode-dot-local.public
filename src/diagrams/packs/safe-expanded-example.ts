import type { Operation, PlatformService } from "../contracts.js";
import { planViewLayout } from "../layout.js";
import { allowsNodeType } from "../projections.js";
import { safeCoverageManifest } from "./safe-catalog.js";

/** A worked model whose objects are reused across the current SAFe projections. */
export async function seedUnifiedSafeExample(service: PlatformService): Promise<void> {
  const source = await service.getModel("safe-ai-demo");
  let { snapshot } = await service.copyWithUnifiedSafe(source.document.id, {
    id: "safe-disciplines-demo",
    name: "SAFe: one model, many perspectives",
    expectedRevision: source.document.revision,
    expectedChecksum: source.checksum,
  });
  const nodes = [
    ["governance", "leanGovernance", "Investment review policy"],
    ["kanban", "portfolioKanban", "Portfolio opportunity flow"],
    ["business-case", "leanBusinessCase", "Support investment case"],
    ["quality", "builtInQuality", "Quality in every increment"],
    ["product-direction", "productStrategy", "Support product strategy"],
    ["customer-feedback", "customerFeedback", "Support customer feedback"],
    ["integrated-solution", "solution", "Customer support solution"],
    ["solution-intent", "solutionIntent", "Support solution intent"],
    ["integration", "integrationPlan", "Connect support and case systems"],
    ["coalition", "guidingCoalition", "Service improvement coalition"],
    ["change", "changeInitiative", "Improve delivery and learning"],
    ["assessment", "assessment", "Quarterly improvement assessment"],
    ["implementation", "implementationRoadmap", "Adoption roadmap"],
    ["release", "release", "Support increment release"],
  ];
  const links = [
    ["defines", "support-portfolio", "governance"],
    ["governs", "governance", "kanban"],
    ["tracks", "kanban", "business-case"],
    ["supports", "quality", "case-team"],
    ["defines", "support-product", "product-direction"],
    ["informs", "customer-feedback", "product-direction"],
    ["defines", "integrated-solution", "solution-intent"],
    ["defines", "integrated-solution", "integration"],
    ["plans", "integration", "summary-feature"],
    ["plans", "coalition", "change"],
    ["defines", "change", "implementation"],
    ["informs", "assessment", "change"],
    ["delivers", "support-train", "release"],
  ];
  const operations: Operation[] = [
    ...nodes.map(
      ([id, type, label]): Operation => ({
        kind: "createEntity",
        entity: { id, type, label, properties: {} },
      }),
    ),
    ...links.map(
      ([type, sourceId, targetId], index): Operation => ({
        kind: "createRelationship",
        relationship: {
          id: `discipline-link-${index}`,
          type,
          sourceId,
          targetId,
          properties: {},
        },
      }),
    ),
    { kind: "renameView", viewId: "main", name: "AI outcomes with common objects" },
  ];
  snapshot = await service.apply(snapshot.document.id, {
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
    operations,
  });
  const profile = service.getModelProfile(snapshot.document);
  for (const preset of [...safeCoverageManifest.bigPictures, ...safeCoverageManifest.disciplines]) {
    const entityIds = Object.values(snapshot.document.entities)
      .filter((entity) => allowsNodeType(profile, preset.viewTypeId, entity.type))
      .map((entity) => entity.id);
    snapshot = await service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        {
          kind: "createView",
          viewId: preset.id,
          name: preset.label,
          viewTypeId: preset.viewTypeId,
        },
        { kind: "includeObjects", viewId: preset.id, entityIds, includeRelations: true },
      ],
    });
    const layout = planViewLayout(snapshot.document, profile, preset.id, {
      algorithm: "layered",
      direction: "right",
      spacing: 45,
    });
    if (layout.operations.length)
      snapshot = await service.apply(snapshot.document.id, {
        expectedRevision: snapshot.document.revision,
        expectedChecksum: snapshot.checksum,
        operations: layout.operations,
      });
  }
}
