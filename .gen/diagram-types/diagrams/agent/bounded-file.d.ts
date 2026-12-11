/** Bound the allocation and read itself, including a file that grows after stat(). */
export declare function readBoundedUtf8File(filename: string, maxBytes: number): Promise<string>;
