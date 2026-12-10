/**
 * The interpreters a tool may name. A tool file is never executed directly:
 * `toolfab run` hands its verified bytes to the interpreter its registry entry
 * names, and approve pins that name from the shebang the human reviewed.
 * Lint and run read the shebang through this one function so the proposal
 * gate, the pinned name and the run-time check cannot disagree.
 */

/** Interpreters `toolfab run` knows how to hand exact bytes to. @internal */
export type _Interpreter = "bash" | "node";

/** What a script's first line says about how it must be run. @internal */
export interface _ShebangReading {
  /** The interpreter to run the script with, or null when the shebang names one toolfab does not support. */
  interpreter: _Interpreter | null;
  /** True when there is no shebang at all; such a script keeps the historical Bash fallback. */
  missingShebang: boolean;
  /** The first line without its line ending, for messages. */
  firstLine: string;
  /**
   * The program the shebang names: an absolute path for the direct form
   * (`#!/bin/bash`), or the bare name for `#!/usr/bin/env bash` and for a
   * script without a shebang, which the system looks up on PATH as the
   * shebang itself would.
   */
  program: string | null;
}

/**
 * Read the interpreter from a script's shebang. Only an unambiguous name
 * without options is accepted (`#!/bin/bash`, `#!/usr/bin/env node`), so that
 * what the reviewer sees in the first line is exactly how the bytes are run.
 * @internal
 */
export function _readShebang(text: string): _ShebangReading {
  const firstLine = (text.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  // A byte order mark hides the shebang from the kernel and from this reader,
  // while an editor shows the reviewer a first line naming an interpreter.
  if (firstLine.startsWith("\uFEFF")) return { interpreter: null, missingShebang: false, firstLine, program: null };
  if (!firstLine.startsWith("#!")) return { interpreter: "bash", missingShebang: true, firstLine, program: "bash" };
  const direct = /^#![ \t]*(\/(?:[^\s/]+\/)*(bash|node))[ \t]*$/.exec(firstLine);
  const env = /^#![ \t]*\/usr\/bin\/env[ \t]+(bash|node)[ \t]*$/.exec(firstLine);
  const name = direct?.[2] ?? env?.[1];
  const interpreter = name === "bash" || name === "node" ? name : null;
  const program = direct?.[1] ?? env?.[1] ?? null;
  return { interpreter, missingShebang: false, firstLine, program: interpreter ? program : null };
}

/** Narrow an untrusted registry value to a supported interpreter name. @internal */
export function _isInterpreter(value: unknown): value is _Interpreter {
  return value === "bash" || value === "node";
}
