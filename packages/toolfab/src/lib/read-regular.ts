import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";

/** Read regular files without waiting for a FIFO writer. @internal */
export function _readRegularFile(path: string): Buffer {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw Object.assign(new Error("unsupported file type"), { code: "EFTYPE" });
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Preserve operating-system errors and identify unsupported file types. @internal */
export function _inspectionReason(error: unknown): string {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    if (error.code === "EFTYPE") return "unsupported file type";
    return error.code;
  }
  return "unreadable";
}
