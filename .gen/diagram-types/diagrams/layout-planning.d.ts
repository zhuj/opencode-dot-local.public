import { z } from "zod";
import { type ModelSnapshot, type Profile } from "./contracts.js";
export { diagramDisplayOptionsSchema } from "./display-options.js";
/** The same read-only planner is used by HTTP, MCP and the browser worker. */
export declare const schematicOptionsSchema: z.ZodObject<{
    preserveGroups: z.ZodOptional<z.ZodBoolean>;
    routingStrategy: z.ZodOptional<z.ZodEnum<{
        balanced: "balanced";
        separate: "separate";
        "share-all": "share-all";
        "share-by-type": "share-by-type";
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
    minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
    minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
    minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
    edgeOverlap: z.ZodOptional<z.ZodEnum<{
        all: "all";
        "by-type": "by-type";
        none: "none";
    }>>;
    crossingPolicy: z.ZodOptional<z.ZodEnum<{
        avoid: "avoid";
        balanced: "balanced";
    }>>;
    algorithm: z.ZodOptional<z.ZodLiteral<"schematic">>;
    operation: z.ZodDefault<z.ZodEnum<{
        "arrange-route": "arrange-route";
        "route-only": "route-only";
    }>>;
    arrangement: z.ZodDefault<z.ZodEnum<{
        banded: "banded";
        staggered: "staggered";
    }>>;
    direction: z.ZodDefault<z.ZodEnum<{
        down: "down";
        left: "left";
        right: "right";
        up: "up";
    }>>;
    spacing: z.ZodDefault<z.ZodNumber>;
    routingSpace: z.ZodDefault<z.ZodEnum<{
        auto: "auto";
        compact: "compact";
    }>>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    respectPins: z.ZodDefault<z.ZodBoolean>;
    preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
    caption: z.ZodDefault<z.ZodEnum<{
        both: "both";
        hidden: "hidden";
        label: "label";
        type: "type";
    }>>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
    edgeRoles: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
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
    }, z.core.$strict>>>;
}, z.core.$strict>;
export declare const layoutActionOptionsSchema: z.ZodObject<{
    preserveGroups: z.ZodOptional<z.ZodBoolean>;
    routingStrategy: z.ZodOptional<z.ZodEnum<{
        balanced: "balanced";
        separate: "separate";
        "share-all": "share-all";
        "share-by-type": "share-by-type";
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
    minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
    minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
    minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
    edgeOverlap: z.ZodOptional<z.ZodEnum<{
        all: "all";
        "by-type": "by-type";
        none: "none";
    }>>;
    crossingPolicy: z.ZodOptional<z.ZodEnum<{
        avoid: "avoid";
        balanced: "balanced";
    }>>;
    preset: z.ZodEnum<{
        flow: "flow";
        hierarchy: "hierarchy";
        route: "route";
    }>;
    direction: z.ZodOptional<z.ZodEnum<{
        down: "down";
        left: "left";
        right: "right";
        up: "up";
    }>>;
    spacing: z.ZodOptional<z.ZodNumber>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    respectPins: z.ZodOptional<z.ZodBoolean>;
    preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const typedLayoutOptionsSchema: z.ZodObject<{
    layerWrapping: z.ZodDefault<z.ZodBoolean>;
    maxLayerSpan: z.ZodOptional<z.ZodNumber>;
    edgeLengthPriority: z.ZodDefault<z.ZodEnum<{
        "longest-first": "longest-first";
        "total-first": "total-first";
    }>>;
    preserveGroups: z.ZodOptional<z.ZodBoolean>;
    routingStrategy: z.ZodOptional<z.ZodEnum<{
        balanced: "balanced";
        separate: "separate";
        "share-all": "share-all";
        "share-by-type": "share-by-type";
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
    minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
    minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
    minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
    edgeOverlap: z.ZodOptional<z.ZodEnum<{
        all: "all";
        "by-type": "by-type";
        none: "none";
    }>>;
    algorithm: z.ZodLiteral<"typed">;
    layoutId: z.ZodString;
    readabilityFirst: z.ZodOptional<z.ZodBoolean>;
    direction: z.ZodOptional<z.ZodEnum<{
        down: "down";
        left: "left";
        right: "right";
        up: "up";
    }>>;
    spacing: z.ZodOptional<z.ZodNumber>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    respectPins: z.ZodOptional<z.ZodBoolean>;
    preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
    routeEdges: z.ZodDefault<z.ZodBoolean>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const layeredLayoutOptionsSchema: z.ZodObject<{
    preserveGroups: z.ZodOptional<z.ZodBoolean>;
    routingStrategy: z.ZodOptional<z.ZodEnum<{
        balanced: "balanced";
        separate: "separate";
        "share-all": "share-all";
        "share-by-type": "share-by-type";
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
    minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
    minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
    minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
    edgeOverlap: z.ZodOptional<z.ZodEnum<{
        all: "all";
        "by-type": "by-type";
        none: "none";
    }>>;
    respectPins: z.ZodDefault<z.ZodBoolean>;
    preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
    direction: z.ZodDefault<z.ZodEnum<{
        down: "down";
        left: "left";
        right: "right";
        up: "up";
    }>>;
    spacing: z.ZodDefault<z.ZodNumber>;
    rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    resetRoutes: z.ZodDefault<z.ZodBoolean>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
    algorithm: z.ZodLiteral<"layered">;
}, z.core.$strict>;
export declare const positionLayoutOptionsSchema: z.ZodObject<{
    preserveGroups: z.ZodOptional<z.ZodBoolean>;
    routingStrategy: z.ZodOptional<z.ZodEnum<{
        balanced: "balanced";
        separate: "separate";
        "share-all": "share-all";
        "share-by-type": "share-by-type";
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
    minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
    minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
    minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
    edgeOverlap: z.ZodOptional<z.ZodEnum<{
        all: "all";
        "by-type": "by-type";
        none: "none";
    }>>;
    respectPins: z.ZodDefault<z.ZodBoolean>;
    preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
    direction: z.ZodDefault<z.ZodEnum<{
        down: "down";
        left: "left";
        right: "right";
        up: "up";
    }>>;
    spacing: z.ZodDefault<z.ZodNumber>;
    rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    resetRoutes: z.ZodDefault<z.ZodBoolean>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
    algorithm: z.ZodEnum<{
        circle: "circle";
        grid: "grid";
        radial: "radial";
    }>;
}, z.core.$strict>;
export declare const enhancedLayeredLayoutOptionsSchema: z.ZodObject<{
    layerWrapping: z.ZodDefault<z.ZodBoolean>;
    maxLayerSpan: z.ZodOptional<z.ZodNumber>;
    preserveGroups: z.ZodOptional<z.ZodBoolean>;
    routingStrategy: z.ZodOptional<z.ZodEnum<{
        balanced: "balanced";
        separate: "separate";
        "share-all": "share-all";
        "share-by-type": "share-by-type";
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
    minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
    minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
    minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
    edgeOverlap: z.ZodOptional<z.ZodEnum<{
        all: "all";
        "by-type": "by-type";
        none: "none";
    }>>;
    direction: z.ZodDefault<z.ZodEnum<{
        down: "down";
        left: "left";
        right: "right";
        up: "up";
    }>>;
    spacing: z.ZodDefault<z.ZodNumber>;
    rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    display: z.ZodOptional<z.ZodObject<{
        mode: z.ZodOptional<z.ZodEnum<{
            structree: "structree";
            "structree-with-slots": "structree-with-slots";
            subsystem: "subsystem";
        }>>;
        slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
            collapsed: "collapsed";
            expanded: "expanded";
        }>>>;
    }, z.core.$strict>>;
    algorithm: z.ZodLiteral<"layered-enhanced">;
    respectPins: z.ZodDefault<z.ZodBoolean>;
    preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
    resetRoutes: z.ZodDefault<z.ZodBoolean>;
    edgeLengthPriority: z.ZodDefault<z.ZodEnum<{
        "longest-first": "longest-first";
        "total-first": "total-first";
    }>>;
}, z.core.$strict>;
export declare const layoutPlanInputSchema: z.ZodObject<{
    viewId: z.ZodUnion<readonly [z.ZodLiteral<"@all">, z.ZodString]>;
    options: z.ZodPrefault<z.ZodUnion<readonly [z.ZodObject<{
        preserveGroups: z.ZodOptional<z.ZodBoolean>;
        routingStrategy: z.ZodOptional<z.ZodEnum<{
            balanced: "balanced";
            separate: "separate";
            "share-all": "share-all";
            "share-by-type": "share-by-type";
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
        minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
        minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
        minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
        edgeOverlap: z.ZodOptional<z.ZodEnum<{
            all: "all";
            "by-type": "by-type";
            none: "none";
        }>>;
        crossingPolicy: z.ZodOptional<z.ZodEnum<{
            avoid: "avoid";
            balanced: "balanced";
        }>>;
        preset: z.ZodEnum<{
            flow: "flow";
            hierarchy: "hierarchy";
            route: "route";
        }>;
        direction: z.ZodOptional<z.ZodEnum<{
            down: "down";
            left: "left";
            right: "right";
            up: "up";
        }>>;
        spacing: z.ZodOptional<z.ZodNumber>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        respectPins: z.ZodOptional<z.ZodBoolean>;
        preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
        display: z.ZodOptional<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                structree: "structree";
                "structree-with-slots": "structree-with-slots";
                subsystem: "subsystem";
            }>>;
            slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        layerWrapping: z.ZodDefault<z.ZodBoolean>;
        maxLayerSpan: z.ZodOptional<z.ZodNumber>;
        edgeLengthPriority: z.ZodDefault<z.ZodEnum<{
            "longest-first": "longest-first";
            "total-first": "total-first";
        }>>;
        preserveGroups: z.ZodOptional<z.ZodBoolean>;
        routingStrategy: z.ZodOptional<z.ZodEnum<{
            balanced: "balanced";
            separate: "separate";
            "share-all": "share-all";
            "share-by-type": "share-by-type";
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
        minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
        minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
        minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
        edgeOverlap: z.ZodOptional<z.ZodEnum<{
            all: "all";
            "by-type": "by-type";
            none: "none";
        }>>;
        algorithm: z.ZodLiteral<"typed">;
        layoutId: z.ZodString;
        readabilityFirst: z.ZodOptional<z.ZodBoolean>;
        direction: z.ZodOptional<z.ZodEnum<{
            down: "down";
            left: "left";
            right: "right";
            up: "up";
        }>>;
        spacing: z.ZodOptional<z.ZodNumber>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        respectPins: z.ZodOptional<z.ZodBoolean>;
        preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
        routeEdges: z.ZodDefault<z.ZodBoolean>;
        display: z.ZodOptional<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                structree: "structree";
                "structree-with-slots": "structree-with-slots";
                subsystem: "subsystem";
            }>>;
            slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        preserveGroups: z.ZodOptional<z.ZodBoolean>;
        routingStrategy: z.ZodOptional<z.ZodEnum<{
            balanced: "balanced";
            separate: "separate";
            "share-all": "share-all";
            "share-by-type": "share-by-type";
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
        minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
        minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
        minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
        edgeOverlap: z.ZodOptional<z.ZodEnum<{
            all: "all";
            "by-type": "by-type";
            none: "none";
        }>>;
        respectPins: z.ZodDefault<z.ZodBoolean>;
        preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
        direction: z.ZodDefault<z.ZodEnum<{
            down: "down";
            left: "left";
            right: "right";
            up: "up";
        }>>;
        spacing: z.ZodDefault<z.ZodNumber>;
        rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        resetRoutes: z.ZodDefault<z.ZodBoolean>;
        display: z.ZodOptional<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                structree: "structree";
                "structree-with-slots": "structree-with-slots";
                subsystem: "subsystem";
            }>>;
            slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>>;
        }, z.core.$strict>>;
        algorithm: z.ZodLiteral<"layered">;
    }, z.core.$strict>, z.ZodObject<{
        layerWrapping: z.ZodDefault<z.ZodBoolean>;
        maxLayerSpan: z.ZodOptional<z.ZodNumber>;
        preserveGroups: z.ZodOptional<z.ZodBoolean>;
        routingStrategy: z.ZodOptional<z.ZodEnum<{
            balanced: "balanced";
            separate: "separate";
            "share-all": "share-all";
            "share-by-type": "share-by-type";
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
        minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
        minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
        minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
        edgeOverlap: z.ZodOptional<z.ZodEnum<{
            all: "all";
            "by-type": "by-type";
            none: "none";
        }>>;
        direction: z.ZodDefault<z.ZodEnum<{
            down: "down";
            left: "left";
            right: "right";
            up: "up";
        }>>;
        spacing: z.ZodDefault<z.ZodNumber>;
        rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        display: z.ZodOptional<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                structree: "structree";
                "structree-with-slots": "structree-with-slots";
                subsystem: "subsystem";
            }>>;
            slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>>;
        }, z.core.$strict>>;
        algorithm: z.ZodLiteral<"layered-enhanced">;
        respectPins: z.ZodDefault<z.ZodBoolean>;
        preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
        resetRoutes: z.ZodDefault<z.ZodBoolean>;
        edgeLengthPriority: z.ZodDefault<z.ZodEnum<{
            "longest-first": "longest-first";
            "total-first": "total-first";
        }>>;
    }, z.core.$strict>, z.ZodObject<{
        preserveGroups: z.ZodOptional<z.ZodBoolean>;
        routingStrategy: z.ZodOptional<z.ZodEnum<{
            balanced: "balanced";
            separate: "separate";
            "share-all": "share-all";
            "share-by-type": "share-by-type";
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
        minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
        minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
        minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
        edgeOverlap: z.ZodOptional<z.ZodEnum<{
            all: "all";
            "by-type": "by-type";
            none: "none";
        }>>;
        respectPins: z.ZodDefault<z.ZodBoolean>;
        preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
        direction: z.ZodDefault<z.ZodEnum<{
            down: "down";
            left: "left";
            right: "right";
            up: "up";
        }>>;
        spacing: z.ZodDefault<z.ZodNumber>;
        rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        resetRoutes: z.ZodDefault<z.ZodBoolean>;
        display: z.ZodOptional<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                structree: "structree";
                "structree-with-slots": "structree-with-slots";
                subsystem: "subsystem";
            }>>;
            slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>>;
        }, z.core.$strict>>;
        algorithm: z.ZodEnum<{
            circle: "circle";
            grid: "grid";
            radial: "radial";
        }>;
    }, z.core.$strict>, z.ZodObject<{
        preserveGroups: z.ZodOptional<z.ZodBoolean>;
        routingStrategy: z.ZodOptional<z.ZodEnum<{
            balanced: "balanced";
            separate: "separate";
            "share-all": "share-all";
            "share-by-type": "share-by-type";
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
        minimumNodeDistance: z.ZodOptional<z.ZodNumber>;
        minimumNodeEdgeDistance: z.ZodOptional<z.ZodNumber>;
        minimumEdgeDistance: z.ZodOptional<z.ZodNumber>;
        edgeOverlap: z.ZodOptional<z.ZodEnum<{
            all: "all";
            "by-type": "by-type";
            none: "none";
        }>>;
        crossingPolicy: z.ZodOptional<z.ZodEnum<{
            avoid: "avoid";
            balanced: "balanced";
        }>>;
        algorithm: z.ZodOptional<z.ZodLiteral<"schematic">>;
        operation: z.ZodDefault<z.ZodEnum<{
            "arrange-route": "arrange-route";
            "route-only": "route-only";
        }>>;
        arrangement: z.ZodDefault<z.ZodEnum<{
            banded: "banded";
            staggered: "staggered";
        }>>;
        direction: z.ZodDefault<z.ZodEnum<{
            down: "down";
            left: "left";
            right: "right";
            up: "up";
        }>>;
        spacing: z.ZodDefault<z.ZodNumber>;
        routingSpace: z.ZodDefault<z.ZodEnum<{
            auto: "auto";
            compact: "compact";
        }>>;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        rootIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        respectPins: z.ZodDefault<z.ZodBoolean>;
        preserveManualRoutes: z.ZodOptional<z.ZodBoolean>;
        caption: z.ZodDefault<z.ZodEnum<{
            both: "both";
            hidden: "hidden";
            label: "label";
            type: "type";
        }>>;
        display: z.ZodOptional<z.ZodObject<{
            mode: z.ZodOptional<z.ZodEnum<{
                structree: "structree";
                "structree-with-slots": "structree-with-slots";
                subsystem: "subsystem";
            }>>;
            slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
                collapsed: "collapsed";
                expanded: "expanded";
            }>>>;
        }, z.core.$strict>>;
        edgeRoles: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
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
        }, z.core.$strict>>>;
    }, z.core.$strict>]>>;
}, z.core.$strict>;
export declare function planSnapshotLayout(snapshot: ModelSnapshot, profile: Profile, input: unknown): Promise<{
    modelId: string;
    viewId: string;
    readOnly: true;
    revision: number;
    checksum: string;
    plan: import("./layout.js").LayoutPlan;
    readability?: {
        viewId: string;
        complete: boolean;
        before: {
            nodes: number;
            routes: number;
            nodeOverlaps: number;
            routeObstacles: number;
            captionCollisions: number;
            invalidRoutes: number;
            sharedSegments: number;
            crossings: number;
            mainPathCrossings: number;
            backwards: number;
            bends: number;
            length: number;
        };
        after: {
            nodes: number;
            routes: number;
            nodeOverlaps: number;
            routeObstacles: number;
            captionCollisions: number;
            invalidRoutes: number;
            sharedSegments: number;
            crossings: number;
            mainPathCrossings: number;
            backwards: number;
            bends: number;
            length: number;
        };
    } | undefined;
    changeSet: {
        expectedRevision: number;
        expectedChecksum: string;
        operations: import("./contracts.js").Operation[];
    };
}>;
