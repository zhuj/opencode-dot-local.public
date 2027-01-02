import * as catalog from "../../subsystems/safe/docs/catalog.ts";

export {
  type SafeAnnouncedCompetency,
  type SafeArticleCoverage,
  type SafeDisciplineId,
  type SafeFacet,
  safeAnnouncedCompetencies,
  safeBigPictureArticles,
  safeFrameworkUrl,
  safeSource,
} from "../../subsystems/safe/docs/catalog.ts";

// The original pack uses each published topic's ID as its persisted view type.
export interface SafePublishedProjection extends catalog.SafePublishedTopic {
  viewTypeId: string;
}
export type SafeDiscipline = catalog.SafeDiscipline & SafePublishedProjection;
export type SafeCompetency = catalog.SafeCompetency & SafePublishedProjection;

function projection<T extends catalog.SafePublishedTopic>(entry: T) {
  return { ...entry, viewTypeId: entry.id };
}

export const safeDisciplines = catalog.safeDisciplines.map(projection);
export const safePublishedCompetencies: readonly SafeCompetency[] =
  catalog.safePublishedCompetencies.map(projection);
export const safeCoreBigPicture = projection(catalog.safeCoreBigPicture);
export const safeAiBigPicture = projection(catalog.safeAiBigPicture);
export const safeDetailProjections = catalog.safeDetailTopics.map(projection);
export const safeCoverageManifest = {
  disciplines: safeDisciplines,
  competencies: [...safePublishedCompetencies, ...catalog.safeAnnouncedCompetencies],
  bigPictures: [safeCoreBigPicture, safeAiBigPicture],
  details: safeDetailProjections,
  bigPictureArticles: catalog.safeBigPictureArticles,
} as const;
