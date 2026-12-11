/**
 * Native dependsOn conversion barrel (R3-W2 split): pure conversion in
 * convert-native-core.ts, preview in convert-native-preview.ts, apply +
 * confined write + coordination lock in convert-native-apply.ts.
 */

export {
  applyProgressDependencyConversions,
  createConversionCoordinationLock,
  type ProgressDependencyConversionWriteOptions,
} from "./convert-native-apply.ts";
export {
  convertLegacyWorkItemRaw,
  type LegacyWorkItemConversion,
  type ProgressDependencyConversionCandidate,
  type ProgressDependencyConversionInvalid,
  type ProgressDependencyConversionPlan,
  type ProgressDependencyConversionResult,
} from "./convert-native-core.ts";
export { previewProgressDependencyConversions } from "./convert-native-preview.ts";
