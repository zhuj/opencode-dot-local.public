import { z } from "zod";

// Import this before application schemas in every browser entry that uses Zod.
// Even Zod's caught Function-constructor probe reports a CSP violation. Disable
// JIT before schema construction so both the probe and compilation are skipped.
z.config({ jitless: true });
