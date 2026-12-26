import { z } from "zod";
import type { PropertySpec } from "./notation.ts";
/** Shared source/export schema; the pure constraint checker also drives diagram validation. */
export declare function propertyValueSchema(spec: PropertySpec): z.ZodType;
