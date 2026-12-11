import type { Entity, Operation, PlatformService } from "./contracts.js";
import { archimateExampleOperations } from "./packs/archimate-example.js";
import { dfdExampleOperations } from "./packs/dfd-example.js";
import { estimationExampleOperations } from "./packs/estimation-example.js";
import { safeDemoSamples } from "./packs/safe-examples.js";
import { seedUnifiedSafeExample } from "./packs/safe-expanded-example.js";

export async function seedExamples(service: PlatformService): Promise<void> {
  // Filesystem mode opens a configured empty storage before optional examples.
  if ((await service.listModels()).some((model) => model.entityCount || model.relationshipCount))
    return;
  const samples = [
    {
      id: "mindmap-demo",
      name: "Explore the platform",
      profileId: "mindmap",
      nodes: [
        { id: "idea", label: "A shared modeling platform", type: "topic", x: 80, y: 210 },
        { id: "rules", label: "Rules and profiles", type: "topic", x: 410, y: 85 },
        { id: "ai", label: "AI through MCP", type: "topic", x: 410, y: 210 },
        { id: "local", label: "Local by default", type: "topic", x: 410, y: 335 },
      ],
      relations: [
        ["idea", "rules"],
        ["idea", "ai"],
        ["idea", "local"],
      ],
      edgeType: "parent",
    },
  ];
  for (const sample of samples) {
    const snapshot = await service.createModel({
      id: sample.id,
      name: sample.name,
      profileId: sample.profileId,
    });
    const operations: Operation[] = [];
    for (const node of sample.nodes) {
      const entity: Entity = {
        id: node.id,
        type: node.type,
        label: node.label,
        properties: node.type === "task" ? { status: node.id === "design" ? "done" : "todo" } : {},
      };
      operations.push(
        { kind: "createEntity", entity },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          occurrence: {
            id: `node-${node.id}`,
            entityId: node.id,
            x: node.x,
            y: node.y,
            width: 220,
            height: 76,
          },
        },
      );
    }
    sample.relations.forEach(([sourceId, targetId], index) => {
      const id = `relation-${index}`;
      operations.push(
        {
          kind: "createRelationship",
          relationship: { id, type: sample.edgeType, sourceId, targetId, properties: {} },
        },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: {
            id: `edge-${index}`,
            relationshipId: id,
            sourceOccurrenceId: `node-${sourceId}`,
            targetOccurrenceId: `node-${targetId}`,
          },
        },
      );
    });
    await service.apply(sample.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations,
    });
  }
  for (const sample of [
    {
      id: "archimate-demo",
      name: "Architecture with property ports",
      profileId: "archimate4",
      operations: archimateExampleOperations(),
    },
    ...safeDemoSamples,
  ]) {
    const snapshot = await service.createModel({
      id: sample.id,
      name: sample.name,
      profileId: sample.profileId,
    });
    await service.apply(sample.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: sample.operations,
    });
  }
  await seedUnifiedSafeExample(service);
  const dfd = await service.createModel({
    id: "dfd-demo",
    name: "Order data flows",
    profileId: "dfd",
  });
  await service.apply(dfd.document.id, {
    expectedRevision: dfd.document.revision,
    expectedChecksum: dfd.checksum,
    operations: dfdExampleOperations(service.getModelProfile(dfd.document)),
  });
  const estimation = await service.createModel({
    id: "estimation-demo",
    name: "Estimate a release in story points",
    profileId: "estimation",
  });
  await service.apply(estimation.document.id, {
    expectedRevision: estimation.document.revision,
    expectedChecksum: estimation.checksum,
    operations: estimationExampleOperations(service.getModelProfile(estimation.document)),
  });
}
