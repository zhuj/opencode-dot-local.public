import type { DocumentationLink } from "../../base/notation.ts";
export type SafeFacet = "Core" | "AI-Native";
export type SafeDisciplineId = "lean-portfolio-management" | "team-and-technical-agility" | "product-development-flow" | "large-solution-integration-and-delivery" | "leadership-and-culture";
export interface SafePublishedTopic {
    id: string;
    label: string;
    url: string;
    description: string;
    facets: readonly SafeFacet[];
    nodeTypes: readonly string[];
    status: "published";
}
export type SafeDiscipline = SafePublishedTopic & {
    id: SafeDisciplineId;
};
export type SafeCompetency = SafePublishedTopic & {
    disciplines: readonly SafeDisciplineId[];
    community?: true;
};
export interface SafeAnnouncedCompetency {
    id: string;
    label: string;
    url: string;
    disciplines: readonly SafeDisciplineId[];
    status: "announced";
}
export declare const safeFrameworkUrl = "https://framework.scaledagile.com/";
export declare const safeSource: (label: string, path: string) => DocumentationLink;
export declare const safeDisciplines: readonly [SafeDiscipline, SafeDiscipline, SafeDiscipline, SafeDiscipline, SafeDiscipline];
export declare const safePublishedCompetencies: readonly SafeCompetency[];
export declare const safeAnnouncedCompetencies: readonly SafeAnnouncedCompetency[];
export declare const safeCoreBigPicture: SafePublishedTopic;
export declare const safeAiBigPicture: SafePublishedTopic;
export declare const safeDetailTopics: readonly [SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic];
export interface SafeArticleCoverage extends DocumentationLink {
    facet: SafeFacet;
    nodeTypes: readonly string[];
}
/** Individually indexed Big Picture articles and the nodes that represent their subject matter. */
export declare const safeBigPictureArticles: readonly SafeArticleCoverage[];
export declare const safeCoverageManifest: {
    disciplines: readonly [SafeDiscipline, SafeDiscipline, SafeDiscipline, SafeDiscipline, SafeDiscipline];
    competencies: (SafeAnnouncedCompetency | SafeCompetency)[];
    bigPictures: SafePublishedTopic[];
    details: readonly [SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic, SafePublishedTopic];
    bigPictureArticles: readonly SafeArticleCoverage[];
};
