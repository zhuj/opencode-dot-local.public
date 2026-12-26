import { checkClasses } from "../../subsystems/class/validation.ts";
import {
  createModelingContext,
  MODELING_SYSTEMS,
} from "../../subsystems/data-type/modeling-context.ts";
import { checkDataTypes } from "../../subsystems/data-type/validation.ts";
import { checkEr } from "../../subsystems/er/validation.ts";
import { checkSequence } from "../../subsystems/sequence/validation.ts";
import { checkUseCase } from "../../subsystems/use-case/validation.ts";
import type { ModelDocument, Profile } from "../contracts.js";
import { classProfile } from "./class.js";
import { dataTypeProfile } from "./data-type.js";
import { erProfile } from "./er.js";
import { sequenceProfile } from "./sequence.js";
import { useCaseProfile } from "./use-case.js";

export { classProfile, dataTypeProfile, erProfile, sequenceProfile, useCaseProfile };
export const modelingProfiles: Profile[] = [
  useCaseProfile,
  dataTypeProfile,
  classProfile,
  sequenceProfile,
  erProfile,
];
export function validateModeling(document: ModelDocument, profile: Profile) {
  const ctx = createModelingContext(document, profile);
  checkUseCase(ctx);
  checkDataTypes(ctx);
  checkClasses(ctx);
  checkSequence(ctx);
  checkEr(ctx);
  return ctx.diagnostics;
}
export function isModelingView(profile: Profile, viewTypeId: string | undefined): boolean {
  const view = profile.viewTypes?.find((view) => view.id === viewTypeId);
  return !!view?.renderer && (MODELING_SYSTEMS as readonly string[]).includes(view.renderer);
}
