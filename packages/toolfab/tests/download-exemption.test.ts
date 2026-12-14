/** Document URL operand selection for wget options that require values. */
import { expect, it } from "vitest";

import { _hasInheritedDownloadExemption } from "../src/lib/download-exemption.js";

it.each([["--backups", "2"], ["--report-speed", "bits"], ["--restrict-file-names", "unix"]])(
  "treats the value of wget %s as an option operand", (option, value) => {
    expect(_hasInheritedDownloadExemption(["wget", option, value, "http://localhost/"])).toBe(true);
    expect(_hasInheritedDownloadExemption(["wget", option, "http://localhost/", "http://example.com/"])).toBe(false);
  },
);
