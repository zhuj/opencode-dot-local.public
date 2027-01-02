import { z } from "zod";
export declare const evolutionArtifactIdSchema: z.ZodString;
export declare const evolutionChangeRequestSchema: z.ZodObject<{
    expectedRevision: z.ZodNumber;
    expectedChecksum: z.ZodString;
    recipeId: z.ZodString;
    version: z.ZodOptional<z.ZodNumber>;
    values: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnknown>, unknown>;
}, z.core.$strict>;
export declare const evolutionOperationRequestSchema: z.ZodObject<{
    expectedRevision: z.ZodNumber;
    expectedChecksum: z.ZodString;
    operations: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"createEntity">;
        entity: z.ZodObject<{
            id: z.ZodString;
            type: z.ZodString;
            label: z.ZodString;
            properties: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, unknown>;
            ports: z.ZodOptional<z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                label: z.ZodString;
                direction: z.ZodEnum<{
                    both: "both";
                    in: "in";
                    out: "out";
                }>;
                side: z.ZodEnum<{
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>;
                offset: z.ZodOptional<z.ZodNumber>;
                property: z.ZodOptional<z.ZodString>;
                edgeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>>;
            metadata: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>>;
            tags: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectTags, unknown>>>;
            flex: z.ZodOptional<z.ZodArray<z.ZodObject<{
                type: z.ZodString;
                schemaVersion: z.ZodOptional<z.ZodNumber>;
                card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>;
                updatedAt: z.ZodOptional<z.ZodISODateTime>;
            }, z.core.$strict>>>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"updateEntity">;
        entityId: z.ZodString;
        type: z.ZodOptional<z.ZodString>;
        label: z.ZodOptional<z.ZodString>;
        properties: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, unknown>>;
        unsetProperties: z.ZodOptional<z.ZodArray<z.ZodString>>;
        metadata: z.ZodOptional<z.ZodNullable<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>>>;
        tags: z.ZodOptional<z.ZodNullable<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectTags, unknown>>>>;
        flex: z.ZodOptional<z.ZodNullable<z.ZodArray<z.ZodObject<{
            type: z.ZodString;
            schemaVersion: z.ZodOptional<z.ZodNumber>;
            card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>;
            updatedAt: z.ZodOptional<z.ZodISODateTime>;
        }, z.core.$strict>>>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"setEntityPorts">;
        entityId: z.ZodString;
        ports: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            direction: z.ZodEnum<{
                both: "both";
                in: "in";
                out: "out";
            }>;
            side: z.ZodEnum<{
                bottom: "bottom";
                left: "left";
                right: "right";
                top: "top";
            }>;
            offset: z.ZodOptional<z.ZodNumber>;
            property: z.ZodOptional<z.ZodString>;
            edgeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"deleteEntity">;
        entityId: z.ZodString;
        cascade: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"createRelationship">;
        relationship: z.ZodObject<{
            id: z.ZodString;
            type: z.ZodString;
            sourceId: z.ZodString;
            targetId: z.ZodString;
            label: z.ZodOptional<z.ZodString>;
            sourcePortId: z.ZodOptional<z.ZodString>;
            targetPortId: z.ZodOptional<z.ZodString>;
            properties: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, unknown>;
            metadata: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>>;
            tags: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectTags, unknown>>>;
            flex: z.ZodOptional<z.ZodArray<z.ZodObject<{
                type: z.ZodString;
                schemaVersion: z.ZodOptional<z.ZodNumber>;
                card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>;
                updatedAt: z.ZodOptional<z.ZodISODateTime>;
            }, z.core.$strict>>>;
            assertion: z.ZodOptional<z.ZodObject<{
                origin: z.ZodOptional<z.ZodEnum<{
                    authored: "authored";
                    imported: "imported";
                    inferred: "inferred";
                }>>;
                reviewState: z.ZodOptional<z.ZodEnum<{
                    accepted: "accepted";
                    disputed: "disputed";
                    proposed: "proposed";
                    retracted: "retracted";
                    superseded: "superseded";
                }>>;
                qualifiers: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    predicate: z.ZodString;
                    value: z.ZodDiscriminatedUnion<[z.ZodObject<{
                        kind: z.ZodLiteral<"reference">;
                        reference: z.ZodString;
                    }, z.core.$strict>, z.ZodObject<{
                        kind: z.ZodLiteral<"literal">;
                        value: z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>;
                        datatype: z.ZodOptional<z.ZodString>;
                        language: z.ZodOptional<z.ZodString>;
                        unit: z.ZodOptional<z.ZodString>;
                    }, z.core.$strict>, z.ZodObject<{
                        kind: z.ZodLiteral<"unknown">;
                    }, z.core.$strict>, z.ZodObject<{
                        kind: z.ZodLiteral<"none">;
                    }, z.core.$strict>], "kind">;
                }, z.core.$strict>>>;
                evidence: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    reference: z.ZodString;
                    locator: z.ZodOptional<z.ZodString>;
                    checksum: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>>>;
                validFrom: z.ZodOptional<z.ZodString>;
                validUntil: z.ZodOptional<z.ZodString>;
                recordedAt: z.ZodOptional<z.ZodString>;
                attributedTo: z.ZodOptional<z.ZodString>;
                derivedFrom: z.ZodOptional<z.ZodArray<z.ZodString>>;
                rule: z.ZodOptional<z.ZodObject<{
                    id: z.ZodString;
                    version: z.ZodString;
                }, z.core.$strict>>;
                reason: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"updateRelationship">;
        relationshipId: z.ZodString;
        type: z.ZodOptional<z.ZodString>;
        label: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        sourceId: z.ZodOptional<z.ZodString>;
        targetId: z.ZodOptional<z.ZodString>;
        properties: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, unknown>>;
        unsetProperties: z.ZodOptional<z.ZodArray<z.ZodString>>;
        sourcePortId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        targetPortId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        metadata: z.ZodOptional<z.ZodNullable<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>>>;
        tags: z.ZodOptional<z.ZodNullable<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectTags, unknown>>>>;
        flex: z.ZodOptional<z.ZodNullable<z.ZodArray<z.ZodObject<{
            type: z.ZodString;
            schemaVersion: z.ZodOptional<z.ZodNumber>;
            card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>;
            updatedAt: z.ZodOptional<z.ZodISODateTime>;
        }, z.core.$strict>>>>;
        assertion: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            origin: z.ZodOptional<z.ZodEnum<{
                authored: "authored";
                imported: "imported";
                inferred: "inferred";
            }>>;
            reviewState: z.ZodOptional<z.ZodEnum<{
                accepted: "accepted";
                disputed: "disputed";
                proposed: "proposed";
                retracted: "retracted";
                superseded: "superseded";
            }>>;
            qualifiers: z.ZodOptional<z.ZodArray<z.ZodObject<{
                predicate: z.ZodString;
                value: z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"reference">;
                    reference: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"literal">;
                    value: z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>;
                    datatype: z.ZodOptional<z.ZodString>;
                    language: z.ZodOptional<z.ZodString>;
                    unit: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"unknown">;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"none">;
                }, z.core.$strict>], "kind">;
            }, z.core.$strict>>>;
            evidence: z.ZodOptional<z.ZodArray<z.ZodObject<{
                reference: z.ZodString;
                locator: z.ZodOptional<z.ZodString>;
                checksum: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>>;
            validFrom: z.ZodOptional<z.ZodString>;
            validUntil: z.ZodOptional<z.ZodString>;
            recordedAt: z.ZodOptional<z.ZodString>;
            attributedTo: z.ZodOptional<z.ZodString>;
            derivedFrom: z.ZodOptional<z.ZodArray<z.ZodString>>;
            rule: z.ZodOptional<z.ZodObject<{
                id: z.ZodString;
                version: z.ZodString;
            }, z.core.$strict>>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"deleteRelationship">;
        relationshipId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"setFlexCardType">;
        typeName: z.ZodString;
        definition: z.ZodObject<{
            name: z.ZodOptional<z.ZodString>;
            version: z.ZodOptional<z.ZodNumber>;
            nodeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
            edgeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
            schema: z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"removeFlexCardType">;
        typeName: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"createView">;
        viewId: z.ZodString;
        name: z.ZodString;
        viewTypeId: z.ZodOptional<z.ZodString>;
        parentViewId: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"renameView">;
        viewId: z.ZodString;
        name: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"setViewType">;
        viewId: z.ZodString;
        viewTypeId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"deleteView">;
        viewId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"setViewSources">;
        viewId: z.ZodString;
        sources: z.ZodArray<z.ZodObject<{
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
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"refreshViewSources">;
        viewId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"setViewGeneration">;
        viewId: z.ZodString;
        policy: z.ZodOptional<z.ZodEnum<{
            automatic: "automatic";
            "legacy-on-open": "legacy-on-open";
            manual: "manual";
            review: "review";
        }>>;
        paused: z.ZodOptional<z.ZodBoolean>;
        placement: z.ZodOptional<z.ZodEnum<{
            "place-new": "place-new";
            "review-affected": "review-affected";
            "review-full": "review-full";
        }>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"setViewMembership">;
        viewId: z.ZodString;
        decision: z.ZodObject<{
            keepEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
            keepRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
            excludeEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
            excludeRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
            unexcludeEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
            unexcludeRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
            removeIncidentManualEdges: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"materializeView">;
        viewId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"restoreViewState">;
        viewId: z.ZodString;
        view: z.ZodNullable<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
            viewTypeId: z.ZodOptional<z.ZodString>;
            parentViewId: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>>;
            nodes: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                width: z.ZodNumber;
                height: z.ZodNumber;
                id: z.ZodString;
                entityId: z.ZodString;
            }, z.core.$strict>>, unknown>;
            edges: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                routingPoints: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                }, z.core.$strict>>>;
                routing: z.ZodOptional<z.ZodEnum<{
                    "orthogonal-rounded": "orthogonal-rounded";
                    polyline: "polyline";
                    smooth: "smooth";
                }>>;
                routeMode: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    manual: "manual";
                }>>;
                labelPlacement: z.ZodOptional<z.ZodNullable<z.ZodObject<{
                    segment: z.ZodNumber;
                    ratio: z.ZodNumber;
                    offset: z.ZodNumber;
                    basis: z.ZodOptional<z.ZodLiteral<"curve">>;
                }, z.core.$strict>>>;
                labelAppearance: z.ZodOptional<z.ZodObject<{
                    mode: z.ZodOptional<z.ZodEnum<{
                        hidden: "hidden";
                        label: "label";
                        type: "type";
                    }>>;
                    position: z.ZodOptional<z.ZodEnum<{
                        auto: "auto";
                        "auto-follow": "auto-follow";
                        "auto-follow-background": "auto-follow-background";
                        "auto-horizontal": "auto-horizontal";
                    }>>;
                    alignment: z.ZodOptional<z.ZodEnum<{
                        horizontal: "horizontal";
                        tangent: "tangent";
                    }>>;
                    background: z.ZodOptional<z.ZodEnum<{
                        box: "box";
                        none: "none";
                    }>>;
                }, z.core.$strict>>;
                id: z.ZodString;
                relationshipId: z.ZodString;
                sourceOccurrenceId: z.ZodString;
                targetOccurrenceId: z.ZodString;
            }, z.core.$strict>>, unknown>;
            layout: z.ZodOptional<z.ZodObject<{
                representation: z.ZodOptional<z.ZodEnum<{
                    presentation: "presentation";
                    structree: "structree";
                }>>;
                slotDisplay: z.ZodOptional<z.ZodEnum<{
                    collapsed: "collapsed";
                    expanded: "expanded";
                }>>;
                structreeMarkdown: z.ZodOptional<z.ZodEnum<{
                    hide: "hide";
                    "per-node": "per-node";
                    show: "show";
                }>>;
                preset: z.ZodOptional<z.ZodEnum<{
                    "layered-enhanced": "layered-enhanced";
                    schematic: "schematic";
                    typed: "typed";
                }>>;
                typedLayout: z.ZodOptional<z.ZodObject<{
                    id: z.ZodString;
                    version: z.ZodNumber;
                }, z.core.$strict>>;
                arrangement: z.ZodOptional<z.ZodEnum<{
                    banded: "banded";
                    staggered: "staggered";
                }>>;
                direction: z.ZodOptional<z.ZodEnum<{
                    down: "down";
                    left: "left";
                    right: "right";
                    up: "up";
                }>>;
                relationDirection: z.ZodOptional<z.ZodEnum<{
                    forward: "forward";
                    reverse: "reverse";
                }>>;
                connectionRouting: z.ZodOptional<z.ZodEnum<{
                    direct: "direct";
                    perpendicular: "perpendicular";
                    smooth: "smooth";
                }>>;
                edgeOverlap: z.ZodOptional<z.ZodEnum<{
                    all: "all";
                    "by-type": "by-type";
                    none: "none";
                }>>;
                minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
                minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
                minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
                spacing: z.ZodOptional<z.ZodNumber>;
                layerWrapping: z.ZodOptional<z.ZodBoolean>;
                maxLayerSpan: z.ZodOptional<z.ZodNumber>;
                edgeLengthPriority: z.ZodOptional<z.ZodEnum<{
                    "longest-first": "longest-first";
                    "total-first": "total-first";
                }>>;
                routingSpace: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    compact: "compact";
                }>>;
                caption: z.ZodOptional<z.ZodEnum<{
                    both: "both";
                    hidden: "hidden";
                    label: "label";
                    type: "type";
                }>>;
                labelPosition: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    "auto-follow": "auto-follow";
                    "auto-follow-background": "auto-follow-background";
                    "auto-horizontal": "auto-horizontal";
                }>>;
                labelAlignment: z.ZodOptional<z.ZodEnum<{
                    horizontal: "horizontal";
                    tangent: "tangent";
                }>>;
                labelBackground: z.ZodOptional<z.ZodEnum<{
                    box: "box";
                    none: "none";
                }>>;
                edgeRoles: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                    role: z.ZodEnum<{
                        annotation: "annotation";
                        association: "association";
                        dependency: "dependency";
                        hierarchy: "hierarchy";
                        traceability: "traceability";
                    }>;
                    direction: z.ZodOptional<z.ZodEnum<{
                        forward: "forward";
                        reverse: "reverse";
                    }>>;
                }, z.core.$strict>>, unknown>>;
            }, z.core.$strict>>;
            nodeHints: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                pinned: z.ZodOptional<z.ZodBoolean>;
                edgeOccurrenceId: z.ZodOptional<z.ZodString>;
                viewReferenceDisplay: z.ZodOptional<z.ZodEnum<{
                    card: "card";
                    embed: "embed";
                }>>;
                containerOccurrenceId: z.ZodOptional<z.ZodString>;
                showMembership: z.ZodOptional<z.ZodBoolean>;
                band: z.ZodOptional<z.ZodString>;
                order: z.ZodOptional<z.ZodNumber>;
                slotDisplay: z.ZodOptional<z.ZodEnum<{
                    collapsed: "collapsed";
                    expanded: "expanded";
                }>>;
                branchSide: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    left: "left";
                    right: "right";
                }>>;
                ports: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                    side: z.ZodOptional<z.ZodEnum<{
                        auto: "auto";
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    offset: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>>>;
            }, z.core.$strict>>, unknown>>;
            sources: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            sourceMembership: z.ZodOptional<z.ZodObject<{
                nodeIds: z.ZodArray<z.ZodString>;
                edgeIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>;
            generation: z.ZodOptional<z.ZodType<import("./view-evolution/contracts.js").ViewGenerationState, unknown, z.core.$ZodTypeInternals<import("./view-evolution/contracts.js").ViewGenerationState, unknown>>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"restoreAllLayout">;
        layout: z.ZodNullable<z.ZodObject<{
            nodes: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                width: z.ZodNumber;
                height: z.ZodNumber;
            }, z.core.$strict>>, unknown>;
            edges: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                routingPoints: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                }, z.core.$strict>>>;
                routing: z.ZodOptional<z.ZodEnum<{
                    "orthogonal-rounded": "orthogonal-rounded";
                    polyline: "polyline";
                    smooth: "smooth";
                }>>;
                routeMode: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    manual: "manual";
                }>>;
                labelPlacement: z.ZodOptional<z.ZodNullable<z.ZodObject<{
                    segment: z.ZodNumber;
                    ratio: z.ZodNumber;
                    offset: z.ZodNumber;
                    basis: z.ZodOptional<z.ZodLiteral<"curve">>;
                }, z.core.$strict>>>;
                labelAppearance: z.ZodOptional<z.ZodObject<{
                    mode: z.ZodOptional<z.ZodEnum<{
                        hidden: "hidden";
                        label: "label";
                        type: "type";
                    }>>;
                    position: z.ZodOptional<z.ZodEnum<{
                        auto: "auto";
                        "auto-follow": "auto-follow";
                        "auto-follow-background": "auto-follow-background";
                        "auto-horizontal": "auto-horizontal";
                    }>>;
                    alignment: z.ZodOptional<z.ZodEnum<{
                        horizontal: "horizontal";
                        tangent: "tangent";
                    }>>;
                    background: z.ZodOptional<z.ZodEnum<{
                        box: "box";
                        none: "none";
                    }>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>, unknown>;
            layout: z.ZodOptional<z.ZodObject<{
                representation: z.ZodOptional<z.ZodEnum<{
                    presentation: "presentation";
                    structree: "structree";
                }>>;
                slotDisplay: z.ZodOptional<z.ZodEnum<{
                    collapsed: "collapsed";
                    expanded: "expanded";
                }>>;
                structreeMarkdown: z.ZodOptional<z.ZodEnum<{
                    hide: "hide";
                    "per-node": "per-node";
                    show: "show";
                }>>;
                preset: z.ZodOptional<z.ZodEnum<{
                    "layered-enhanced": "layered-enhanced";
                    schematic: "schematic";
                    typed: "typed";
                }>>;
                typedLayout: z.ZodOptional<z.ZodObject<{
                    id: z.ZodString;
                    version: z.ZodNumber;
                }, z.core.$strict>>;
                arrangement: z.ZodOptional<z.ZodEnum<{
                    banded: "banded";
                    staggered: "staggered";
                }>>;
                direction: z.ZodOptional<z.ZodEnum<{
                    down: "down";
                    left: "left";
                    right: "right";
                    up: "up";
                }>>;
                relationDirection: z.ZodOptional<z.ZodEnum<{
                    forward: "forward";
                    reverse: "reverse";
                }>>;
                connectionRouting: z.ZodOptional<z.ZodEnum<{
                    direct: "direct";
                    perpendicular: "perpendicular";
                    smooth: "smooth";
                }>>;
                edgeOverlap: z.ZodOptional<z.ZodEnum<{
                    all: "all";
                    "by-type": "by-type";
                    none: "none";
                }>>;
                minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
                minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
                minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
                spacing: z.ZodOptional<z.ZodNumber>;
                layerWrapping: z.ZodOptional<z.ZodBoolean>;
                maxLayerSpan: z.ZodOptional<z.ZodNumber>;
                edgeLengthPriority: z.ZodOptional<z.ZodEnum<{
                    "longest-first": "longest-first";
                    "total-first": "total-first";
                }>>;
                routingSpace: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    compact: "compact";
                }>>;
                caption: z.ZodOptional<z.ZodEnum<{
                    both: "both";
                    hidden: "hidden";
                    label: "label";
                    type: "type";
                }>>;
                labelPosition: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    "auto-follow": "auto-follow";
                    "auto-follow-background": "auto-follow-background";
                    "auto-horizontal": "auto-horizontal";
                }>>;
                labelAlignment: z.ZodOptional<z.ZodEnum<{
                    horizontal: "horizontal";
                    tangent: "tangent";
                }>>;
                labelBackground: z.ZodOptional<z.ZodEnum<{
                    box: "box";
                    none: "none";
                }>>;
                edgeRoles: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                    role: z.ZodEnum<{
                        annotation: "annotation";
                        association: "association";
                        dependency: "dependency";
                        hierarchy: "hierarchy";
                        traceability: "traceability";
                    }>;
                    direction: z.ZodOptional<z.ZodEnum<{
                        forward: "forward";
                        reverse: "reverse";
                    }>>;
                }, z.core.$strict>>, unknown>>;
            }, z.core.$strict>>;
            nodeHints: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                pinned: z.ZodOptional<z.ZodBoolean>;
                edgeOccurrenceId: z.ZodOptional<z.ZodString>;
                viewReferenceDisplay: z.ZodOptional<z.ZodEnum<{
                    card: "card";
                    embed: "embed";
                }>>;
                containerOccurrenceId: z.ZodOptional<z.ZodString>;
                showMembership: z.ZodOptional<z.ZodBoolean>;
                band: z.ZodOptional<z.ZodString>;
                order: z.ZodOptional<z.ZodNumber>;
                slotDisplay: z.ZodOptional<z.ZodEnum<{
                    collapsed: "collapsed";
                    expanded: "expanded";
                }>>;
                branchSide: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    left: "left";
                    right: "right";
                }>>;
                ports: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                    side: z.ZodOptional<z.ZodEnum<{
                        auto: "auto";
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    offset: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>>>;
            }, z.core.$strict>>, unknown>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"restoreIdentityAliases">;
        aliases: z.ZodNullable<z.ZodType<import("./object-merge/contracts.js").IdentityAliases, unknown, z.core.$ZodTypeInternals<import("./object-merge/contracts.js").IdentityAliases, unknown>>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"restoreViewSources">;
        viewId: z.ZodString;
        sources: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
        sourceMembership: z.ZodOptional<z.ZodObject<{
            nodeIds: z.ZodArray<z.ZodString>;
            edgeIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>;
        generation: z.ZodOptional<z.ZodType<import("./view-evolution/contracts.js").ViewGenerationState, unknown, z.core.$ZodTypeInternals<import("./view-evolution/contracts.js").ViewGenerationState, unknown>>>;
        occurrences: z.ZodOptional<z.ZodObject<{
            nodes: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                width: z.ZodNumber;
                height: z.ZodNumber;
                id: z.ZodString;
                entityId: z.ZodString;
            }, z.core.$strict>>, unknown>;
            edges: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                routingPoints: z.ZodOptional<z.ZodArray<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                }, z.core.$strict>>>;
                routing: z.ZodOptional<z.ZodEnum<{
                    "orthogonal-rounded": "orthogonal-rounded";
                    polyline: "polyline";
                    smooth: "smooth";
                }>>;
                routeMode: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    manual: "manual";
                }>>;
                labelPlacement: z.ZodOptional<z.ZodNullable<z.ZodObject<{
                    segment: z.ZodNumber;
                    ratio: z.ZodNumber;
                    offset: z.ZodNumber;
                    basis: z.ZodOptional<z.ZodLiteral<"curve">>;
                }, z.core.$strict>>>;
                labelAppearance: z.ZodOptional<z.ZodObject<{
                    mode: z.ZodOptional<z.ZodEnum<{
                        hidden: "hidden";
                        label: "label";
                        type: "type";
                    }>>;
                    position: z.ZodOptional<z.ZodEnum<{
                        auto: "auto";
                        "auto-follow": "auto-follow";
                        "auto-follow-background": "auto-follow-background";
                        "auto-horizontal": "auto-horizontal";
                    }>>;
                    alignment: z.ZodOptional<z.ZodEnum<{
                        horizontal: "horizontal";
                        tangent: "tangent";
                    }>>;
                    background: z.ZodOptional<z.ZodEnum<{
                        box: "box";
                        none: "none";
                    }>>;
                }, z.core.$strict>>;
                id: z.ZodString;
                relationshipId: z.ZodString;
                sourceOccurrenceId: z.ZodString;
                targetOccurrenceId: z.ZodString;
            }, z.core.$strict>>, unknown>;
            nodeHints: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                pinned: z.ZodOptional<z.ZodBoolean>;
                edgeOccurrenceId: z.ZodOptional<z.ZodString>;
                viewReferenceDisplay: z.ZodOptional<z.ZodEnum<{
                    card: "card";
                    embed: "embed";
                }>>;
                containerOccurrenceId: z.ZodOptional<z.ZodString>;
                showMembership: z.ZodOptional<z.ZodBoolean>;
                band: z.ZodOptional<z.ZodString>;
                order: z.ZodOptional<z.ZodNumber>;
                slotDisplay: z.ZodOptional<z.ZodEnum<{
                    collapsed: "collapsed";
                    expanded: "expanded";
                }>>;
                branchSide: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    left: "left";
                    right: "right";
                }>>;
                ports: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                    side: z.ZodOptional<z.ZodEnum<{
                        auto: "auto";
                        bottom: "bottom";
                        left: "left";
                        right: "right";
                        top: "top";
                    }>>;
                    offset: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>>>;
            }, z.core.$strict>>, unknown>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cloneView">;
        sourceViewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
        viewId: z.ZodString;
        name: z.ZodString;
        selection: z.ZodOptional<z.ZodArray<z.ZodString>>;
        viewTypeId: z.ZodOptional<z.ZodString>;
        parentViewId: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"includeObjects">;
        viewId: z.ZodString;
        entityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        relationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        includeRelations: z.ZodOptional<z.ZodBoolean>;
        position: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"addNodeOccurrence">;
        viewId: z.ZodString;
        occurrence: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            width: z.ZodNumber;
            height: z.ZodNumber;
            id: z.ZodString;
            entityId: z.ZodString;
        }, z.core.$strict>;
        includeRelations: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"updateNodeOccurrence">;
        viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
        occurrenceId: z.ZodString;
        bounds: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            width: z.ZodNumber;
            height: z.ZodNumber;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"addEdgeOccurrence">;
        viewId: z.ZodString;
        occurrence: z.ZodObject<{
            routingPoints: z.ZodOptional<z.ZodArray<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, z.core.$strict>>>;
            routing: z.ZodOptional<z.ZodEnum<{
                "orthogonal-rounded": "orthogonal-rounded";
                polyline: "polyline";
                smooth: "smooth";
            }>>;
            routeMode: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                manual: "manual";
            }>>;
            labelPlacement: z.ZodOptional<z.ZodNullable<z.ZodObject<{
                segment: z.ZodNumber;
                ratio: z.ZodNumber;
                offset: z.ZodNumber;
                basis: z.ZodOptional<z.ZodLiteral<"curve">>;
            }, z.core.$strict>>>;
            labelAppearance: z.ZodOptional<z.ZodObject<{
                mode: z.ZodOptional<z.ZodEnum<{
                    hidden: "hidden";
                    label: "label";
                    type: "type";
                }>>;
                position: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    "auto-follow": "auto-follow";
                    "auto-follow-background": "auto-follow-background";
                    "auto-horizontal": "auto-horizontal";
                }>>;
                alignment: z.ZodOptional<z.ZodEnum<{
                    horizontal: "horizontal";
                    tangent: "tangent";
                }>>;
                background: z.ZodOptional<z.ZodEnum<{
                    box: "box";
                    none: "none";
                }>>;
            }, z.core.$strict>>;
            id: z.ZodString;
            relationshipId: z.ZodString;
            sourceOccurrenceId: z.ZodString;
            targetOccurrenceId: z.ZodString;
        }, z.core.$strict>;
    }, z.core.$strict>, z.ZodObject<{
        routingPoints: z.ZodOptional<z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, z.core.$strict>>>;
        labelPlacement: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            segment: z.ZodNumber;
            ratio: z.ZodNumber;
            offset: z.ZodNumber;
            basis: z.ZodOptional<z.ZodLiteral<"curve">>;
        }, z.core.$strict>>>;
        routing: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            "orthogonal-rounded": "orthogonal-rounded";
            polyline: "polyline";
            smooth: "smooth";
        }>>>;
        routeMode: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            auto: "auto";
            manual: "manual";
        }>>>;
        labelAppearance: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                hidden: "hidden";
                label: "label";
                type: "type";
            }>>;
            position: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                "auto-follow": "auto-follow";
                "auto-follow-background": "auto-follow-background";
                "auto-horizontal": "auto-horizontal";
            }>>;
            alignment: z.ZodOptional<z.ZodEnum<{
                horizontal: "horizontal";
                tangent: "tangent";
            }>>;
            background: z.ZodOptional<z.ZodEnum<{
                box: "box";
                none: "none";
            }>>;
        }, z.core.$strict>>>;
        kind: z.ZodLiteral<"updateEdgeOccurrence">;
        viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
        occurrenceId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"updateViewLayout">;
        viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
        nodes: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            width: z.ZodNumber;
            height: z.ZodNumber;
        }, z.core.$strict>>, unknown>>;
        edges: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
            routingPoints: z.ZodOptional<z.ZodArray<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, z.core.$strict>>>;
            labelPlacement: z.ZodOptional<z.ZodNullable<z.ZodObject<{
                segment: z.ZodNumber;
                ratio: z.ZodNumber;
                offset: z.ZodNumber;
                basis: z.ZodOptional<z.ZodLiteral<"curve">>;
            }, z.core.$strict>>>;
            routing: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
                "orthogonal-rounded": "orthogonal-rounded";
                polyline: "polyline";
                smooth: "smooth";
            }>>>;
            routeMode: z.ZodOptional<z.ZodNullable<z.ZodEnum<{
                auto: "auto";
                manual: "manual";
            }>>>;
            labelAppearance: z.ZodOptional<z.ZodNullable<z.ZodObject<{
                mode: z.ZodOptional<z.ZodEnum<{
                    hidden: "hidden";
                    label: "label";
                    type: "type";
                }>>;
                position: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    "auto-follow": "auto-follow";
                    "auto-follow-background": "auto-follow-background";
                    "auto-horizontal": "auto-horizontal";
                }>>;
                alignment: z.ZodOptional<z.ZodEnum<{
                    horizontal: "horizontal";
                    tangent: "tangent";
                }>>;
                background: z.ZodOptional<z.ZodEnum<{
                    box: "box";
                    none: "none";
                }>>;
            }, z.core.$strict>>>;
        }, z.core.$strict>>, unknown>>;
        settings: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            representation: z.ZodOptional<z.ZodEnum<{
                presentation: "presentation";
                structree: "structree";
            }>>;
            slotDisplay: z.ZodOptional<z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>;
            structreeMarkdown: z.ZodOptional<z.ZodEnum<{
                hide: "hide";
                "per-node": "per-node";
                show: "show";
            }>>;
            preset: z.ZodOptional<z.ZodEnum<{
                "layered-enhanced": "layered-enhanced";
                schematic: "schematic";
                typed: "typed";
            }>>;
            typedLayout: z.ZodOptional<z.ZodObject<{
                id: z.ZodString;
                version: z.ZodNumber;
            }, z.core.$strict>>;
            arrangement: z.ZodOptional<z.ZodEnum<{
                banded: "banded";
                staggered: "staggered";
            }>>;
            direction: z.ZodOptional<z.ZodEnum<{
                down: "down";
                left: "left";
                right: "right";
                up: "up";
            }>>;
            relationDirection: z.ZodOptional<z.ZodEnum<{
                forward: "forward";
                reverse: "reverse";
            }>>;
            connectionRouting: z.ZodOptional<z.ZodEnum<{
                direct: "direct";
                perpendicular: "perpendicular";
                smooth: "smooth";
            }>>;
            edgeOverlap: z.ZodOptional<z.ZodEnum<{
                all: "all";
                "by-type": "by-type";
                none: "none";
            }>>;
            minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
            minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
            minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
            spacing: z.ZodOptional<z.ZodNumber>;
            layerWrapping: z.ZodOptional<z.ZodBoolean>;
            maxLayerSpan: z.ZodOptional<z.ZodNumber>;
            edgeLengthPriority: z.ZodOptional<z.ZodEnum<{
                "longest-first": "longest-first";
                "total-first": "total-first";
            }>>;
            routingSpace: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                compact: "compact";
            }>>;
            caption: z.ZodOptional<z.ZodEnum<{
                both: "both";
                hidden: "hidden";
                label: "label";
                type: "type";
            }>>;
            labelPosition: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                "auto-follow": "auto-follow";
                "auto-follow-background": "auto-follow-background";
                "auto-horizontal": "auto-horizontal";
            }>>;
            labelAlignment: z.ZodOptional<z.ZodEnum<{
                horizontal: "horizontal";
                tangent: "tangent";
            }>>;
            labelBackground: z.ZodOptional<z.ZodEnum<{
                box: "box";
                none: "none";
            }>>;
            edgeRoles: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
                role: z.ZodEnum<{
                    annotation: "annotation";
                    association: "association";
                    dependency: "dependency";
                    hierarchy: "hierarchy";
                    traceability: "traceability";
                }>;
                direction: z.ZodOptional<z.ZodEnum<{
                    forward: "forward";
                    reverse: "reverse";
                }>>;
            }, z.core.$strict>>, unknown>>;
        }, z.core.$strict>>>;
        nodeHints: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodNullable<z.ZodObject<{
            pinned: z.ZodOptional<z.ZodBoolean>;
            edgeOccurrenceId: z.ZodOptional<z.ZodString>;
            viewReferenceDisplay: z.ZodOptional<z.ZodEnum<{
                card: "card";
                embed: "embed";
            }>>;
            containerOccurrenceId: z.ZodOptional<z.ZodString>;
            showMembership: z.ZodOptional<z.ZodBoolean>;
            band: z.ZodOptional<z.ZodString>;
            order: z.ZodOptional<z.ZodNumber>;
            slotDisplay: z.ZodOptional<z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>;
            branchSide: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                left: "left";
                right: "right";
            }>>;
            ports: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                side: z.ZodOptional<z.ZodEnum<{
                    auto: "auto";
                    bottom: "bottom";
                    left: "left";
                    right: "right";
                    top: "top";
                }>>;
                offset: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>>>;
        }, z.core.$strict>>>, unknown>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"removeOccurrence">;
        viewId: z.ZodString;
        occurrenceId: z.ZodString;
    }, z.core.$strict>], "kind">>;
}, z.core.$strict>;
export declare const evolutionApplyRequestSchema: z.ZodObject<{
    expectedRevision: z.ZodNumber;
    expectedChecksum: z.ZodString;
    previewId: z.ZodString;
}, z.core.$strict>;
export declare const evolutionCaptureRequestSchema: z.ZodObject<{
    expectedRevision: z.ZodNumber;
    expectedChecksum: z.ZodString;
    name: z.ZodString;
    note: z.ZodOptional<z.ZodString>;
    scope: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"model">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"view">;
        viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
    }, z.core.$strict>], "kind">;
}, z.core.$strict>;
export declare const evolutionScenarioCreateSchema: z.ZodObject<{
    name: z.ZodString;
}, z.core.$strict>;
export declare const evolutionCompareRequestSchema: z.ZodObject<{
    before: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"live">;
        modelId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"snapshot">;
        snapshotId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"scenario">;
        scenarioId: z.ZodString;
    }, z.core.$strict>], "kind">;
    after: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"live">;
        modelId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"snapshot">;
        snapshotId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"scenario">;
        scenarioId: z.ZodString;
    }, z.core.$strict>], "kind">;
}, z.core.$strict>;
export declare const evolutionMergeRequestSchema: z.ZodObject<{
    resolutions: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodObject<{
        choice: z.ZodEnum<{
            baseline: "baseline";
            current: "current";
            scenario: "scenario";
        }>;
    }, z.core.$strict>, z.ZodObject<{
        choice: z.ZodLiteral<"custom">;
        value: z.ZodOptional<z.ZodUnknown>;
        delete: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>]>>>;
    expectedRevision: z.ZodOptional<z.ZodNumber>;
    expectedChecksum: z.ZodOptional<z.ZodString>;
    expectedScenarioRevision: z.ZodOptional<z.ZodNumber>;
    expectedScenarioChecksum: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const evolutionMergeApplySchema: z.ZodObject<{
    expectedRevision: z.ZodNumber;
    expectedChecksum: z.ZodString;
    previewId: z.ZodString;
    expectedScenarioRevision: z.ZodNumber;
    expectedScenarioChecksum: z.ZodString;
}, z.core.$strict>;
