import { safeAiVocabulary, safeCoreVocabulary } from "../../subsystems/safe/vocabulary/legacy.ts";
import { renderSafe } from "./safe-appearance.js";

export const safeCoreProfile = renderSafe(safeCoreVocabulary);
export const safeAiProfile = renderSafe(safeAiVocabulary);
