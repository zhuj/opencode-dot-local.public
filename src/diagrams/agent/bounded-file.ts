import { open } from "node:fs/promises";
import { TextDecoder } from "node:util";

/** Bound the allocation and read itself, including a file that grows after stat(). */
export async function readBoundedUtf8File(filename: string, maxBytes: number): Promise<string> {
  const handle = await open(filename, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes)
      throw new Error("File exceeds its admitted type or size budget.");
    const buffer = Buffer.alloc(maxBytes + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size > maxBytes) throw new Error("File exceeds its size budget.");
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size));
  } finally {
    await handle.close();
  }
}
