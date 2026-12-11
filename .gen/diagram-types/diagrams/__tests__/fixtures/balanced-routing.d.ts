import type { ModelDocument, Profile } from "../../contracts.js";
/** Synthetic reconstruction of the described topology, not the user's measured drawing. */
export declare const balancedFixtureProfile: Profile;
export declare function alignedCardsFixture(): {
    document: ModelDocument;
    profile: Profile;
};
/** Smaller fixture for end-to-end guarded persistence; the middle card blocks the original link. */
export declare function guardedRoutingFixture(): {
    document: ModelDocument;
    profile: Profile;
};
