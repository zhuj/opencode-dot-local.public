import * as catalog from "../../subsystems/safe/docs/catalog.ts";
export { type SafeAnnouncedCompetency, type SafeArticleCoverage, type SafeDisciplineId, type SafeFacet, safeAnnouncedCompetencies, safeBigPictureArticles, safeFrameworkUrl, safeSource, } from "../../subsystems/safe/docs/catalog.ts";
export interface SafePublishedProjection extends catalog.SafePublishedTopic {
    viewTypeId: string;
}
export type SafeDiscipline = catalog.SafeDiscipline & SafePublishedProjection;
export type SafeCompetency = catalog.SafeCompetency & SafePublishedProjection;
export declare const safeDisciplines: (catalog.SafePublishedTopic & {
    id: catalog.SafeDisciplineId;
} & {
    viewTypeId: string;
})[];
export declare const safePublishedCompetencies: readonly SafeCompetency[];
export declare const safeCoreBigPicture: catalog.SafePublishedTopic & {
    viewTypeId: string;
};
export declare const safeAiBigPicture: catalog.SafePublishedTopic & {
    viewTypeId: string;
};
export declare const safeDetailProjections: (catalog.SafePublishedTopic & {
    viewTypeId: string;
})[];
export declare const safeCoverageManifest: {
    readonly disciplines: (catalog.SafePublishedTopic & {
        id: catalog.SafeDisciplineId;
    } & {
        viewTypeId: string;
    })[];
    readonly competencies: readonly (catalog.SafeAnnouncedCompetency | SafeCompetency)[];
    readonly bigPictures: readonly [catalog.SafePublishedTopic & {
        viewTypeId: string;
    }, catalog.SafePublishedTopic & {
        viewTypeId: string;
    }];
    readonly details: (catalog.SafePublishedTopic & {
        viewTypeId: string;
    })[];
    readonly bigPictureArticles: readonly catalog.SafeArticleCoverage[];
};
