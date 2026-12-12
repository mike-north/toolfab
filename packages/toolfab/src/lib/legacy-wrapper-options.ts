/** Compatibility data from the inherited executable projection. */

/** The exact wrapper spellings recognized by the inherited hook. @internal */
export const _LEGACY_WRAPPER_NAMES = ["bash", "sh", "env", "command", "exec", "sudo", "nohup", "time", "source", ".", "node"] as const;

/** Flag spellings the inherited projection treated as taking a separate operand. @internal */
export const _LEGACY_WRAPPER_OPTIONS = {
  sudo: [
    "-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U",
    "--user", "--group", "--host", "--prompt", "--chdir", "--role", "--type", "--other-user",
  ],
  env: [
    "-u", "-C", "-S", "--unset", "--chdir", "--split-string", "--block-signal", "--default-signal", "--ignore-signal",
  ],
  time: ["-o", "-f", "--output", "--format"],
  node: ["-r", "--require", "--import", "--loader", "-e", "--eval", "-p", "--print", "--env-file"],
} as const;
