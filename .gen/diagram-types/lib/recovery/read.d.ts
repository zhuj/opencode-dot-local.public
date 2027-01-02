import { type BigIntStats } from "node:fs";
import type { RecoveryDirectory } from "./directory.ts";
import { type ReadPage, type ReadRangeOptions } from "./types.ts";
/** Narrow positional I/O seam; callers retain ownership of this handle. */
export interface RangeSource {
    stat(): Promise<BigIntStats>;
    read(buffer: Buffer, offset: number, length: number, position: number): Promise<{
        readonly bytesRead: number;
    }>;
}
export declare function readPage(source: RangeSource, options: ReadRangeOptions): Promise<ReadPage>;
export declare function readFile(root: RecoveryDirectory, options: ReadRangeOptions): Promise<ReadPage>;
