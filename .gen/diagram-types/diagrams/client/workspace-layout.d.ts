import "./workspace-layout.css";
export declare function flushWorkspaceLayout(): void;
/** Resizing and disclosure behavior for the shell, independent of model rendering. */
export declare function createWorkspaceLayout(): {
    revealTools: () => void;
    revealInspector(): void;
    dispose(): void;
};
