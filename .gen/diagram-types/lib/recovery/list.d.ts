import type { RecoveryDirectory } from "./directory.ts";
import { type ListOptions, type ListPage } from "./types.ts";
/** Pagination reopens/replays OS directory order, not a stable cursor. Even
 * unchanged stat metadata cannot rule out concurrent omissions or duplicates. */
export declare function listDirectory(root: RecoveryDirectory, options: ListOptions): Promise<ListPage>;
