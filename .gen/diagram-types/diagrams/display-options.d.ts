import { z } from "zod";
/** Transient rendering and calculation input, absent from model and saved-view schemas. */
export declare const diagramDisplayOptionsSchema: z.ZodObject<{
    mode: z.ZodOptional<z.ZodEnum<{
        structree: "structree";
        "structree-with-slots": "structree-with-slots";
        subsystem: "subsystem";
    }>>;
    slotOverrides: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodEnum<{
        collapsed: "collapsed";
        expanded: "expanded";
    }>>>;
}, z.core.$strict>;
