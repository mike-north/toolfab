/** Historical download patterns that mining recognizes in saved configuration. */

/** Retain the inherited text markers and case sensitivity for local destinations. */
const LOCAL_DESTINATION = /localhost|127\.0\.0\.1/;
const DOWNLOAD_COMMANDS = ["curl", "wget"];

/** Mining uses the same defaults and preserves their exact config keys. @internal */
export const _DOWNLOAD_WATCH_PATTERNS = DOWNLOAD_COMMANDS.map((command) =>
  String.raw`(^|[|&;( ])${command}\b(?!.*(${LOCAL_DESTINATION.source}))`);
