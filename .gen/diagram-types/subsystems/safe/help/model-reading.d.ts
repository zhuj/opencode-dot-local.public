import type { DocumentationLink } from "../../base/notation.ts";
export declare const roleSource: DocumentationLink;
export declare const cadenceSource: DocumentationLink;
export declare function articleLinks(id: string): DocumentationLink[];
export declare const edgeSources: Readonly<Record<string, DocumentationLink[]>>;
