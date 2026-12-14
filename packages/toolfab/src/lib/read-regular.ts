import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";

/** Read only regular files, opening without waiting for a FIFO writer. @internal */
export function _readRegularFile(path: string): Buffer {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw new Error("not a regular file");
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}
