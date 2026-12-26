import { safeLegacyNodeAliases, safeVocabulary } from "../../subsystems/safe/vocabulary/unified.ts";
import type { Profile } from "../contracts.js";
import { renderSafe } from "./safe-appearance.js";
import { safeUnifiedViewTypes } from "./safe-views.js";

export {
  safeLegacyEdgeAliases,
  safeLegacyNodeAliases,
} from "../../subsystems/safe/vocabulary/unified.ts";
export { safeLegacyViewAliases } from "./safe-views.js";

const rendered = renderSafe(safeVocabulary);
export const safeUnifiedProfile: Profile = {
  ...rendered,
  viewTypes: safeUnifiedViewTypes(rendered, safeLegacyNodeAliases),
};
