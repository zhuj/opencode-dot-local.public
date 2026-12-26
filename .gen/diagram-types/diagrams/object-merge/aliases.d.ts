import type { ModelDocument } from "../contracts.js";
import type { IdentityAliases, ObjectMergeLineage } from "./contracts.js";
export declare const resolveEntityAlias: (document: Pick<ModelDocument, "identityAliases">, id: string) => string;
export declare const resolveRelationshipAlias: (document: Pick<ModelDocument, "identityAliases">, id: string) => string | null;
export declare function mergedIdentityAliases(before: IdentityAliases | undefined, additions: ObjectMergeLineage): IdentityAliases;
