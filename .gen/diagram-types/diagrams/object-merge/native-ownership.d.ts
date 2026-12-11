export declare function insideMergeRoot(root: string, path: string): boolean;
/** Narrow admission of the already mounted registry's Markdown sources to the joint journal. */
export declare function nativeMergeOwnership(base: (path: string) => boolean): {
    owns(path: string): boolean;
    admit(ownerRoot: string, sourceRoot: string, definitions: readonly {
        directory: string;
    }[]): void;
};
/** A project can host its native vault beside .local; neither side gains arbitrary file ownership. */
export declare function projectMergeOwnership(projectRoot: string, objectRoot: string, sourceRoot: string, definitions: readonly {
    directory: string;
}[]): {
    owns(path: string): boolean;
    admit(ownerRoot: string, sourceRoot: string, definitions: readonly {
        directory: string;
    }[]): void;
};
