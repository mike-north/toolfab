import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";

/** Cap each regular-file inspection at 16 MiB, including files that grow while being read. */
const MAX_INSPECTION_BYTES = 16 * 1024 * 1024;

/** Read only regular files without waiting for a FIFO writer or allocating without a bound. @internal */
export function _readRegularFile(path: string): Buffer {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw Object.assign(new Error("unsupported file type"), { code: "EFTYPE" });
    const tooLarge = (): Error => Object.assign(new Error("too large to inspect (16 MiB limit)"), { code: "EFBIG" });
    if (info.size > MAX_INSPECTION_BYTES) throw tooLarge();
    const chunks: Buffer[] = [];
    let size = 0;
    for (;;) {
      const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, MAX_INSPECTION_BYTES + 1 - size));
      const read = readSync(fd, chunk, 0, chunk.length, null);
      if (read === 0) break;
      size += read;
      if (size > MAX_INSPECTION_BYTES) throw tooLarge();
      chunks.push(chunk.subarray(0, read));
    }
    return Buffer.concat(chunks, size);
  } finally {
    closeSync(fd);
  }
}

/** Preserve operating-system errors and identify the bounded-read limit. @internal */
export function _inspectionReason(error: unknown): string {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    if (error.code === "EFBIG") return "too large to inspect (16 MiB limit)";
    if (error.code === "EFTYPE") return "unsupported file type";
    return error.code;
  }
  return "unreadable";
}
