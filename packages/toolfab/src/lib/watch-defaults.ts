/** The shipped watchlist's exceptions for local download invocations. */
import { basename } from "node:path";

/** Retain the inherited text markers and case sensitivity for local destinations. */
const LOCAL_DESTINATION = /localhost|127\.0\.0\.1/;
const DOWNLOAD_COMMANDS = ["curl", "wget"];

/** Mining uses the same defaults and preserves their exact config keys. @internal */
export const _DOWNLOAD_WATCH_PATTERNS = DOWNLOAD_COMMANDS.map((command) =>
  String.raw`(^|[|&;( ])${command}\b(?!.*(${LOCAL_DESTINATION.source}))`);

/** Apply the local-download exception to one resolved invocation's arguments. @internal */
export function _hasInheritedDownloadExemption(argv: readonly (string | null)[]): boolean {
  const [executable, ...args] = argv;
  return !!executable && DOWNLOAD_COMMANDS.includes(basename(executable)) &&
    args.some((word) => word !== null && LOCAL_DESTINATION.test(word));
}
