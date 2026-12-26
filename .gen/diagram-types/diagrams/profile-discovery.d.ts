import { type Profile } from "./contracts.js";
export declare function profileIdentity(profile: Profile): {
    id: string;
    version: string;
    systems: import("./contracts.js").SystemPin[];
    digest: string;
};
type ProfileSelector = {
    modelId: string;
} | {
    profileId: string;
    version: string;
};
export declare function profileSummary(profile: Profile, selector: ProfileSelector): {
    id: string;
    version: string;
    systems: import("./contracts.js").SystemPin[];
    digest: string;
    label: string;
    nodeTypes: {
        id: string;
        label: string;
        systemId?: string | undefined;
        localTypeId?: string | undefined;
    }[];
    edgeTypes: {
        id: string;
        label: string;
        systemId?: string | undefined;
        localTypeId?: string | undefined;
    }[];
    viewTypes: {
        id: string;
        label: string;
        systemId?: string | undefined;
        localTypeId?: string | undefined;
    }[];
    counts: {
        nodeTypes: number;
        edgeTypes: number;
        viewTypes: number;
    };
    lookup: {
        types: {
            tool: string;
            arguments: {
                modelId: string;
                detail: string;
            } | {
                profileId: string;
                version: string;
                detail: string;
            };
        };
        endpoints?: {
            tool: string;
            arguments: {
                modelId: string;
            };
            requiredArguments: string[];
        } | undefined;
    };
};
export declare function profileFragment(profile: Profile, ids: readonly string[], selector: ProfileSelector): {
    id: string;
    version: string;
    systems: import("./contracts.js").SystemPin[];
    digest: string;
    partial: boolean;
    nodeTypes: import("./contracts.js").NodeType[];
    edgeTypes: import("./contracts.js").EdgeType[];
    viewTypes: import("./contracts.js").ViewType[];
    constraints: {
        kind: "acyclic" | "forest";
        edgeTypes: string[];
    }[];
    lookup: {
        types: {
            tool: string;
            arguments: {
                modelId: string;
                detail: string;
            } | {
                profileId: string;
                version: string;
                detail: string;
            };
        };
        endpoints?: {
            tool: string;
            arguments: {
                modelId: string;
            };
            requiredArguments: string[];
        } | undefined;
    };
};
export {};
