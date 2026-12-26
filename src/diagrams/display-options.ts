import { z } from "zod";
import { PRESENTATION_MODES, SLOT_DISPLAYS } from "./contracts.js";
import { identifierSchema } from "./profiles.js";

/** Transient rendering and calculation input, absent from model and saved-view schemas. */
export const diagramDisplayOptionsSchema = z
  .object({
    mode: z.enum(PRESENTATION_MODES).optional(),
    slotOverrides: z.record(identifierSchema, z.enum(SLOT_DISPLAYS)).optional(),
  })
  .strict();
