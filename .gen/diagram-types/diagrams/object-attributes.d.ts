import { z } from "zod";
import type { ObjectMetadata, ObjectTags } from "./contracts.js";
/** Keep arbitrary JSON keys verbatim; ordinary Zod records strip an own __proto__ data key. */
export declare const objectMetadataSchema: z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>;
export declare const objectTagsSchema: z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectTags, unknown>>;
