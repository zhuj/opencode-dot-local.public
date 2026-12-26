import type { NodeType, Profile, TypeOrigin } from "../contracts.js";
export type DotLocalDefinitionGroup = "structree" | "memory" | "progress" | "tasks" | "safe";
export type DotLocalRelationKind = "contains" | "owns" | "depends" | "uses" | "justifies" | "relates";
export interface DotLocalRelationType {
    readonly path: string;
    readonly kind: DotLocalRelationKind;
    readonly sourceType: string;
    readonly targetType: string;
    readonly cardinality: "one" | "many";
    readonly edgeId: string;
    readonly portId: string;
}
export interface DotLocalDefinition {
    readonly name: string;
    readonly directory: string;
    readonly description: string;
    readonly group: DotLocalDefinitionGroup;
    readonly fieldsProfile: string;
    readonly registryPath: string;
    readonly schemaPath: string;
    readonly schema: Readonly<Record<string, unknown>>;
    readonly relations: readonly DotLocalRelationType[];
}
export interface DotLocalCatalog {
    readonly upstream: {
        readonly repository: string;
        readonly commit: string;
        readonly license: string;
    };
    readonly profile: Profile;
    readonly definitions: readonly DotLocalDefinition[];
}
/** Frozen lookup for historical pins and the source-free model API. Mounted projects use live profiles. */
export declare const dotLocalCatalog: DotLocalCatalog;
export declare const legacyDotLocalProfile: Profile;
export declare const DOT_LOCAL_SYSTEM_ID: string;
export declare const PROJECT_SOURCE_SYSTEM = "project-sources";
export declare const authoredPlanningNodeTypes: readonly NodeType[];
export declare const activeDotLocalDefinitions: readonly DotLocalDefinition[];
export declare const structreeDefinitions: readonly DotLocalDefinition[];
export declare const dotLocalProfile: Profile;
export declare const nativeDotLocalProfiles: readonly Profile[];
export declare const structreeProfile: Profile;
export declare function isCanonicalDotLocalSourceSystem(id: string, version?: string): boolean;
export declare function isDotLocalSourceSystem(id: string, version?: string): boolean;
export declare function isDotLocalSourceType(type: TypeOrigin | undefined): boolean;
export declare function dotLocalTypeOrigin(localTypeId: string): TypeOrigin;
export declare function dotLocalDefinition(type: string): DotLocalDefinition | undefined;
export declare function dotLocalSchema(type: string): Readonly<Record<string, unknown>> | undefined;
export declare function dotLocalRelationType(sourceType: string, path: string): DotLocalRelationType | undefined;
export declare function isRetiredDotLocalDefinition(type: string): boolean;
export declare function isRetiredDotLocalType(type: TypeOrigin | undefined): boolean;
