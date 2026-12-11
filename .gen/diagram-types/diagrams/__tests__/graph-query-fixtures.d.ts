import type { ModelDocument, Profile } from "../contracts.js";
import { type GraphQueryRequest } from "../graph-query.js";
export declare function graphQueryFixture(): {
    document: ModelDocument;
    profile: Profile;
    snapshot: import("../graph-query.js").GraphQuerySnapshot;
};
export declare function graphQueryParityCases(profile: Profile): {
    name: string;
    request: GraphQueryRequest;
}[];
