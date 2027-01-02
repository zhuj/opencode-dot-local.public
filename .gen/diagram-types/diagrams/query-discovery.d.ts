import { z } from "zod";
import type { ModelDocument, Profile } from "./contracts.js";
export declare function describeGraphQuery(document: ModelDocument, profile: Profile, options?: {
    cardOffset?: number;
    cardLimit?: number;
}): {
    engine: {
        language: "jq";
        version: "1.8.2";
        packageVersion: "3.0.0-jq-1.8.2";
        contractVersion: 1;
        wasmSha256: "27d493c06601e9cbc7112ef4198ee71a0dc3e9c9a4a1754e73888841da6c450a";
    };
    limits: {
        expressionCharacters: 1048576;
        sourceExpressionCharacters: 65536;
        inputBytes: number;
        outputBytes: number;
        diagnosticBytes: number;
        results: 250000;
        memoryBytes: number;
        timeoutMs: 15000;
        maximumTimeoutMs: 60000;
        queue: 16;
    };
    requestSchema: z.core.ZodStandardJSONSchemaPayload<z.ZodObject<{
        expression: z.ZodString;
        resultKind: z.ZodOptional<z.ZodEnum<{
            json: "json";
            selection: "selection";
        }>>;
        parameters: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>>;
        language: z.ZodOptional<z.ZodLiteral<"jq">>;
        outputFormat: z.ZodOptional<z.ZodEnum<{
            json: "json";
            yaml: "yaml";
        }>>;
        context: z.ZodOptional<z.ZodObject<{
            now: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    inputSchema: {
        $schema: string;
        $id: string;
        type: string;
        required: string[];
        $defs: {
            json: {
                anyOf: ({
                    type: string[];
                    items?: undefined;
                    additionalProperties?: undefined;
                } | {
                    type: string;
                    items: {
                        $ref: string;
                    };
                    additionalProperties?: undefined;
                } | {
                    items?: undefined;
                    type: string;
                    additionalProperties: {
                        $ref: string;
                    };
                })[];
            };
        };
        properties: {
            contractVersion: {
                const: number;
            };
            model: {
                type: string;
                required: string[];
                properties: {
                    id: {
                        type: string;
                    };
                    name: {
                        type: string;
                    };
                    revision: {
                        type: string;
                        minimum: number;
                    };
                };
            };
            scope: {
                type: string;
                required: string[];
                properties: {
                    kind: {
                        enum: string[];
                    };
                    viewId: {
                        type: string;
                    };
                };
            };
            context: {
                type: string;
                required: string[];
                properties: {
                    now: {
                        type: string;
                        description: string;
                    };
                };
            };
            nodes: {
                type: string;
                items: {
                    type: string;
                    required: string[];
                    properties: {
                        id: {
                            type: string;
                            description: string;
                        };
                        type: {
                            type: string;
                        };
                        title: {
                            type: string;
                            description: string;
                        };
                        label: {
                            type: string;
                        };
                        subsystem: {
                            type: string;
                        };
                        properties: {
                            type: string;
                            additionalProperties: {
                                $ref: string;
                            };
                        };
                        metadata: {
                            type: string;
                            additionalProperties: {
                                $ref: string;
                            };
                        };
                        tags: {
                            type: string;
                            additionalProperties: {
                                type: string;
                            };
                        };
                        flex: {
                            type: string;
                            items: {
                                type: string;
                                required: string[];
                                properties: {
                                    type: {
                                        type: string;
                                    };
                                    card: {
                                        type: string;
                                        additionalProperties: {
                                            $ref: string;
                                        };
                                    };
                                    schemaVersion: {
                                        type: string;
                                        minimum: number;
                                    };
                                    updatedAt: {
                                        type: string;
                                    };
                                };
                            };
                        };
                        text: {
                            type: string;
                            items: {
                                type: string;
                            };
                            description: string;
                        };
                        source: {
                            type: string;
                            required: string[];
                            properties: {
                                systemId: {
                                    type: string;
                                };
                                kind: {
                                    type: string;
                                };
                            };
                        };
                        kind: {
                            const: string;
                        };
                        ports: {
                            type: string;
                            items: {
                                type: string;
                            };
                        };
                    };
                };
            };
            edges: {
                type: string;
                items: {
                    type: string;
                    required: string[];
                    properties: {
                        id: {
                            type: string;
                            description: string;
                        };
                        type: {
                            type: string;
                        };
                        title: {
                            type: string;
                            description: string;
                        };
                        label: {
                            type: string;
                        };
                        subsystem: {
                            type: string;
                        };
                        properties: {
                            type: string;
                            additionalProperties: {
                                $ref: string;
                            };
                        };
                        metadata: {
                            type: string;
                            additionalProperties: {
                                $ref: string;
                            };
                        };
                        tags: {
                            type: string;
                            additionalProperties: {
                                type: string;
                            };
                        };
                        flex: {
                            type: string;
                            items: {
                                type: string;
                                required: string[];
                                properties: {
                                    type: {
                                        type: string;
                                    };
                                    card: {
                                        type: string;
                                        additionalProperties: {
                                            $ref: string;
                                        };
                                    };
                                    schemaVersion: {
                                        type: string;
                                        minimum: number;
                                    };
                                    updatedAt: {
                                        type: string;
                                    };
                                };
                            };
                        };
                        text: {
                            type: string;
                            items: {
                                type: string;
                            };
                            description: string;
                        };
                        source: {
                            type: string;
                            required: string[];
                            properties: {
                                systemId: {
                                    type: string;
                                };
                                kind: {
                                    type: string;
                                };
                            };
                        };
                        kind: {
                            const: string;
                        };
                        sourceId: {
                            type: string;
                        };
                        targetId: {
                            type: string;
                        };
                        sourcePortId: {
                            type: string;
                        };
                        targetPortId: {
                            type: string;
                        };
                    };
                };
            };
            flexCardTypes: {
                type: string;
                additionalProperties: {
                    type: string;
                };
                description: string;
            };
        };
    };
    sourceRulesSchema: z.core.ZodStandardJSONSchemaPayload<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodOptional<z.ZodString>;
        viewTypeId: z.ZodOptional<z.ZodString>;
        enabled: z.ZodOptional<z.ZodBoolean>;
        nodeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
            field: z.ZodEnum<{
                expression: "expression";
                flex: "flex";
                id: "id";
                metadata: "metadata";
                properties: "properties";
                tags: "tags";
                text: "text";
                title: "title";
                type: "type";
            }>;
            path: z.ZodOptional<z.ZodArray<z.ZodString>>;
            operator: z.ZodEnum<{
                contains: "contains";
                equals: "equals";
                exists: "exists";
                gt: "gt";
                gte: "gte";
                lt: "lt";
                lte: "lte";
                matches: "matches";
                notContains: "notContains";
                notEquals: "notEquals";
                notExists: "notExists";
            }>;
            value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
            caseSensitive: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>>;
        edgeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
            field: z.ZodEnum<{
                expression: "expression";
                flex: "flex";
                id: "id";
                metadata: "metadata";
                properties: "properties";
                tags: "tags";
                text: "text";
                title: "title";
                type: "type";
            }>;
            path: z.ZodOptional<z.ZodArray<z.ZodString>>;
            operator: z.ZodEnum<{
                contains: "contains";
                equals: "equals";
                exists: "exists";
                gt: "gt";
                gte: "gte";
                lt: "lt";
                lte: "lte";
                matches: "matches";
                notContains: "notContains";
                notEquals: "notEquals";
                notExists: "notExists";
            }>;
            value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
            caseSensitive: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>>;
        expression: z.ZodOptional<z.ZodString>;
        recipe: z.ZodOptional<z.ZodObject<{
            id: z.ZodString;
            version: z.ZodNumber;
            parameters: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodArray<z.ZodString>, z.ZodNull]>>, unknown>;
            nodeTypeIds: z.ZodArray<z.ZodString>;
            edgeTypeIds: z.ZodArray<z.ZodString>;
            queryDigest: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>>>;
    selectionSchema: {
        type: string;
        required: string[];
        additionalProperties: boolean;
        properties: {
            nodeIds: {
                type: string;
                items: {
                    type: string;
                };
            };
            edgeIds: {
                type: string;
                items: {
                    type: string;
                };
            };
        };
    };
    semantics: {
        identities: string;
        selection: string;
        sources: string;
        attributes: string;
        environment: string;
    };
    examples: ({
        name: string;
        expression: string;
        resultKind: string;
        parameters?: undefined;
    } | {
        name: string;
        expression: string;
        parameters: {
            team: string;
            owner?: undefined;
        };
        resultKind: string;
    } | {
        name: string;
        expression: string;
        parameters: {
            team?: undefined;
            owner: string;
        };
        resultKind: string;
    })[];
    profile: {
        id: string;
        version: string;
        nodeTypes: {
            id: string;
            label: string;
            systemId: string;
        }[];
        edgeTypes: {
            id: string;
            label: string;
            systemId: string;
        }[];
        viewTypes: {
            id: string;
            label: string;
        }[];
    };
    cardTypeNames: string[];
    flexCardTypes: {
        [k: string]: import("./contracts.js").FlexCardType;
    };
    cardTypesPage: {
        offset: number;
        limit: number;
        total: number;
        nextOffset: number | null;
    };
};
