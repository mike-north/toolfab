/** Node.js CLI options that affect which argv word names the script. */
import { _LEGACY_WRAPPER_OPTIONS } from "./legacy-wrapper-options.js";

/**
 * These modes take code, a package command, or other input in place of a
 * script entrypoint. Informational and syntax-check modes do not run the file.
 * @internal
 */
export const _NODE_NON_SCRIPT_MODE = /^(?:-[ep]|-[chv]$|--(?:eval|print|run|check|help|version|v8-options|completion-bash|prof-process|build-sea|experimental-sea-config)(?:=|$))/;

/**
 * Required separate operands from the documented Node.js CLI and its aliases.
 * Options with optional attached values, such as --inspect and --config-file,
 * do not consume the following word. V8's documented numeric flags are
 * included where they support a separate value.
 *
 * @see https://nodejs.org/api/cli.html
 * @see https://github.com/nodejs/node/blob/v22.18.0/src/node_options.cc
 * @internal
 */
export const _NODE_SCRIPT_OPTION_OPERANDS: ReadonlySet<string> = new Set([
  ..._LEGACY_WRAPPER_OPTIONS.node.filter((flag) => !_NODE_NON_SCRIPT_MODE.test(flag)),
  "-C", "--conditions",
  "--allow-fs-read", "--allow-fs-write",
  "--bench-isolation", "--bench-name-pattern", "--bench-reporter", "--bench-reporter-destination",
  "--bench-samples", "--bench-warmup",
  "--build-snapshot-config",
  "--cpu-prof-dir", "--cpu-prof-interval", "--cpu-prof-name",
  "--debug-port", "--inspect-port", "--inspect-publish-uid",
  "--diagnostic-dir", "--disable-proto", "--disable-warning", "--dns-result-order",
  "--env-file-if-exists",
  "--experimental-config-file", "--experimental-default-type", "--experimental-loader",
  "--experimental-package-map", "--experimental-test-isolation", "--experimental-test-tag-filter",
  "--heap-prof-dir", "--heap-prof-interval", "--heap-prof-name",
  "--heapsnapshot-near-heap-limit", "--heapsnapshot-signal", "--icu-data-dir", "--input-type",
  "--localstorage-file",
  "--max-http-header-size", "--max-old-space-size", "--max-old-space-size-percentage", "--max-semi-space-size",
  "--network-family-autoselection-attempt-timeout",
  "--openssl-config", "--process-timeout", "--redirect-warnings",
  "--report-dir", "--report-directory", "--report-filename", "--report-signal",
  "--secure-heap", "--secure-heap-min", "--snapshot-blob", "--stack-trace-limit",
  "--test-concurrency", "--test-coverage-branches", "--test-coverage-exclude", "--test-coverage-functions",
  "--test-coverage-include", "--test-coverage-lines", "--test-global-setup", "--test-isolation",
  "--test-name-pattern", "--test-random-seed", "--test-reporter", "--test-reporter-destination",
  "--test-rerun-failures", "--test-shard", "--test-skip-pattern", "--test-timeout",
  "--title", "--tls-cipher-list", "--tls-keylog",
  "--trace-event-categories", "--trace-event-file-pattern", "--trace-require-module",
  "--unhandled-rejections", "--use-largepages", "--v8-pool-size", "--vfs-load",
  "--watch-kill-signal", "--watch-path",
]);
