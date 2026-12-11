import type { FrameworkConfig } from "../lib/types.ts";
/** Aliases contain no records. Every target remains in its owning subsystem. */
export declare const domainObjectLinks: readonly Readonly<{
    source: string;
    alias: `.domains/${string}/${string}`;
    kind: "annotation" | import("./domain-objects/storage.ts").ObjectSourceKind;
}>[];
/** Add generic access to canonical YAML/JSON sources without adopting diagram or private file records. */
export declare function ensureDomainObjectLinks(projectRoot: string, config: FrameworkConfig): Promise<void>;
/** Writable default hosts initialize owner routes; legacy and custom native records keep their existing owner. */
export declare function ensureSubsystemLayout(projectRoot: string, config: FrameworkConfig): Promise<void>;
