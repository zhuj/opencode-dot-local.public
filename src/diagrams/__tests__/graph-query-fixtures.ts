import type { ModelDocument, Profile } from "../contracts.js";
import {
  compileViewSources,
  createGraphQuerySnapshot,
  type GraphQueryRequest,
} from "../graph-query.js";
import { ProfileRegistry } from "../profiles.js";

export function graphQueryFixture() {
  const base = new ProfileRegistry().get("mindmap");
  const profile: Profile = {
    ...base,
    nodeTypes: [...base.nodeTypes, { ...base.nodeTypes[0], id: "note", label: "Note" }],
    viewTypes: [{ id: "topics", label: "Topics", nodeTypes: ["topic"] }],
  };
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "query-fixture",
    name: "Query fixture",
    revision: 7,
    profile: { id: profile.id, version: profile.version },
    entities: {
      a: {
        id: "a",
        type: "topic",
        label: "Payments API",
        properties: {},
        tags: { environment: "production" },
        metadata: {
          team: "payments",
          "risk.score": null,
          enabled: false,
          zero: 0,
          labels: ["hot", "customer"],
        },
        flex: [
          {
            type: "risk-review",
            card: { score: 4, status: "open" },
            updatedAt: "2026-11-27T09:00:00Z",
          },
        ],
      },
      b: {
        id: "b",
        type: "topic",
        label: "Billing worker",
        properties: {},
        metadata: { team: "payments" },
        flex: [{ type: "risk-review", card: { score: 1, status: "open" } }],
      },
      c: {
        id: "c",
        type: "topic",
        label: "ÜBER проверка",
        properties: {},
        metadata: { team: "platform" },
        flex: [
          { type: "risk-review", card: { score: 4, status: "closed" } },
          { type: "other", card: { score: 1, status: "open" } },
        ],
      },
      d: {
        id: "d",
        type: "note",
        label: "External",
        properties: {},
        metadata: JSON.parse('{"__proto__":{"value":"ordinary data"}}'),
      },
    },
    relationships: {
      ab: {
        id: "ab",
        type: "parent",
        sourceId: "a",
        targetId: "b",
        label: "production",
        properties: {},
        tags: { environment: "production" },
      },
      bc: {
        id: "bc",
        type: "parent",
        sourceId: "b",
        targetId: "c",
        label: "review",
        properties: {},
        metadata: { rating: 2 },
      },
      ad: { id: "ad", type: "parent", sourceId: "a", targetId: "d", properties: {} },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          "placed-a": { id: "placed-a", entityId: "a", x: 0, y: 0, width: 100, height: 50 },
          "again-a": { id: "again-a", entityId: "a", x: 0, y: 100, width: 100, height: 50 },
          "placed-b": { id: "placed-b", entityId: "b", x: 200, y: 0, width: 100, height: 50 },
        },
        edges: {
          "placed-ab": {
            id: "placed-ab",
            relationshipId: "ab",
            sourceOccurrenceId: "placed-a",
            targetOccurrenceId: "placed-b",
          },
        },
      },
    },
  };
  const snapshot = createGraphQuerySnapshot(document, profile, undefined, { now: 1_795_770_000 });
  return { document, profile, snapshot };
}

export function graphQueryParityCases(
  profile: Profile,
): { name: string; request: GraphQueryRequest }[] {
  return [
    {
      name: "jq streams preserve false and null",
      request: {
        expression: "false, null, empty, (reduce range(1;5) as $n (0; . + $n))",
        resultKind: "json",
      },
    },
    {
      name: "fixed environment and UTC clock",
      request: {
        expression: '[now, $context.now, env, (0 | localtime), (0 | strflocaltime("%Y-%m-%d"))]',
        resultKind: "json",
      },
    },
    {
      name: "typed card predicate",
      request: {
        expression: compileViewSources(profile, [
          {
            id: "risk",
            nodeFilters: [
              {
                field: "expression",
                operator: "matches",
                value:
                  'any(.flex[]?; .type == "risk-review" and .card.score >= 3 and .card.status == "open")',
              },
            ],
          },
        ]),
      },
    },
    {
      name: "YAML output and explicit parameters",
      request: {
        expression: ".nodes | map(select(.metadata.team == $params.team)) | map({id,title})",
        parameters: { team: "payments" },
        resultKind: "json",
        outputFormat: "yaml",
      },
    },
    {
      name: "source intersection",
      request: {
        expression: compileViewSources(profile, [
          {
            id: "payments",
            nodeFilters: [
              { field: "metadata", path: ["team"], operator: "equals", value: "payments" },
            ],
            edgeFilters: [
              { field: "tags", path: ["environment"], operator: "equals", value: "production" },
            ],
          },
        ]),
      },
    },
    {
      name: "independent source union",
      request: {
        expression: compileViewSources(profile, [
          { id: "a-only", nodeFilters: [{ field: "id", operator: "equals", value: "a" }] },
          { id: "b-only", nodeFilters: [{ field: "id", operator: "equals", value: "b" }] },
        ]),
      },
    },
    {
      name: "Unicode case-insensitive quick text",
      request: {
        expression: compileViewSources(profile, [], {
          empty: "all",
          quick: { text: "über ПРОВЕРКА" },
        }),
      },
    },
    {
      name: "dotted own key explicit null",
      request: {
        expression: compileViewSources(profile, [
          {
            id: "null",
            nodeFilters: [
              { field: "metadata", path: ["risk.score"], operator: "equals", value: null },
            ],
          },
        ]),
      },
    },
    {
      name: "missing is distinct from null",
      request: {
        expression: compileViewSources(profile, [
          {
            id: "missing",
            nodeFilters: [{ field: "metadata", path: ["risk.score"], operator: "notExists" }],
          },
        ]),
      },
    },
    { name: "edge-only context", request: { expression: '{nodeIds:[],edgeIds:["bc","bc"]}' } },
    {
      name: "arbitrary keys",
      request: {
        expression: '.nodes[] | select(.id == "d") | .metadata["__proto__"].value',
        resultKind: "json",
      },
    },
    {
      name: "scoped literal ID rejected",
      request: {
        expression: compileViewSources(profile, [
          { id: "escape", viewTypeId: "topics", expression: '{nodeIds:["d"],edgeIds:[]}' },
        ]),
      },
    },
    { name: "syntax error", request: { expression: ".nodes | [" } },
    {
      name: "partial result followed by runtime error",
      request: { expression: '{nodeIds:[],edgeIds:[]}, error("no partial membership")' },
    },
    {
      name: "multi-output selection rejected",
      request: { expression: "{nodeIds:[],edgeIds:[]}, {nodeIds:[],edgeIds:[]}" },
    },
    { name: "foreign ID rejected", request: { expression: '{nodeIds:["missing"],edgeIds:[]}' } },
    { name: "empty output rejected", request: { expression: "empty" } },
  ];
}
