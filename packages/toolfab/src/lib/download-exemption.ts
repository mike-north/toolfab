/** Identify the loopback URL operands covered by the inherited download exception. */
import { basename } from "node:path";

import { _optionSpelling, type _RuntimeWord } from "./runtime-word.js";

/** Only options with known arity can establish that the remaining operands are URLs. */
const DOWNLOAD_OPTIONS = {
  curl: {
    values: new Set(["--cookie", "--cookie-jar", "--data", "--data-ascii", "--data-binary", "--data-raw", "--data-urlencode",
      "--dump-header", "--form", "--form-string", "--header", "--max-time", "--output", "--output-dir", "--referer",
      "--request", "--retry", "--upload-file", "--user", "--user-agent", "--write-out", "--connect-timeout",
      "-A", "-b", "-c", "-d", "-D", "-e", "-F", "-H", "-m", "-o", "-T", "-u", "-w", "-X"]),
    flags: new Set(["--compressed", "--disable", "--fail", "--fail-with-body", "--globoff", "--head", "--include",
      "--insecure", "--location", "--next", "--no-progress-meter", "--remote-name", "--show-error", "--silent", "--verbose",
      "-:", "-f", "-g", "-G", "-I", "-i", "-k", "-L", "-N", "-O", "-q", "-S", "-s", "-v", "-4", "-6"]),
  },
  wget: {
    values: new Set(["--append-output", "--directory-prefix", "--header", "--output-document", "--output-file", "--post-data",
      "--referer", "--timeout", "--tries", "--user", "--user-agent", "-a", "-o", "-O", "-P", "-t", "-T", "-U"]),
    flags: new Set(["--continue", "--no-check-certificate", "--no-verbose", "--quiet", "--server-response", "--spider",
      "--verbose", "-c", "-nv", "-q", "-S", "-v", "-4", "-6"]),
  },
};

/** A runtime hole can fill the port or resource, after a literal loopback hostname. */
const LOOPBACK_URL_PREFIX = /^(?:[a-z][\da-z+.-]*:\/\/)?(?:localhost|127\.0\.0\.1)[:/?#]/i;

/**
 * Validate the written URL, including the usual schemeless local spelling.
 * A sample value checks the URL template's fixed syntax. The hook has no
 * runtime expansion values, so this is a syntactic exemption.
 */
function isLoopbackUrl(word: string | _RuntimeWord | null | undefined): boolean {
  if (!word) return false;
  if (typeof word !== "string" && !LOOPBACK_URL_PREFIX.test(word.fragments[0] ?? "")) return false;
  const text = typeof word === "string" ? word : word.fragments.join("1");
  if (/[\s{}]/.test(text)) return false;
  const schemeless = /^(?:localhost|127\.0\.0\.1)(?:[:/?#]|$)/i.test(text);
  const url = URL.parse(schemeless ? `http://${text}` : text);
  return url?.hostname === "localhost" || url?.hostname === "127.0.0.1";
}

/** Read a URL attached to its option while keeping runtime holes in the operand. */
function attachedUrl(word: string | _RuntimeWord): string | _RuntimeWord {
  const offset = "--url=".length;
  if (typeof word === "string") return word.slice(offset);
  const [prefix = "", ...fragments] = word.fragments;
  return { fragments: [prefix.slice(offset), ...fragments] };
}

/** Return the number of following words consumed by a known non-URL option. */
function optionOperands(word: string, { values, flags }: typeof DOWNLOAD_OPTIONS.curl): number | undefined {
  if (flags.has(word)) return 0;
  if (values.has(word)) return 1;
  if (word.startsWith("--")) {
    const equals = word.indexOf("=");
    return equals > 0 && values.has(word.slice(0, equals)) ? 0 : undefined;
  }
  for (let index = 1; index < word.length; index++) {
    const flag = `-${word.charAt(index)}`;
    if (values.has(flag)) return index === word.length - 1 ? 1 : 0;
    if (!flags.has(flag)) return undefined;
  }
  return word.length > 1 ? 0 : undefined;
}

/**
 * An exemption requires at least one explicit URL and all URL operands to be loopback.
 * Unknown words or option grammars leave ordinary replacement matching in effect.
 * @see https://curl.se/docs/manpage.html
 * @see https://www.gnu.org/software/wget/manual/html_node/Invoking.html
 * @internal
 */
export function _hasInheritedDownloadExemption(argv: readonly (string | _RuntimeWord | null)[]): boolean {
  const [executable, ...args] = argv;
  if (typeof executable !== "string" || !executable) return false;
  const command = basename(executable);
  if (command !== "curl" && command !== "wget") return false;
  let optionsEnded = false;
  let hasUrl = false;
  for (let index = 0; index < args.length; index++) {
    const word = args[index];
    if (word == null) return false;
    const option = optionsEnded ? null : _optionSpelling(word);
    if (!optionsEnded && word === "--") {
      optionsEnded = true;
      continue;
    }
    if (command === "curl" && (option === "--url" || option?.startsWith("--url="))) {
      if (!isLoopbackUrl(option === "--url" ? args[++index] : attachedUrl(word))) return false;
    } else if (option?.startsWith("-")) {
      const operands = optionOperands(option, DOWNLOAD_OPTIONS[command]);
      if (operands === undefined || index + operands >= args.length) return false;
      index += operands;
      continue;
    } else if (!isLoopbackUrl(word)) {
      return false;
    }
    hasUrl = true;
  }
  return hasUrl;
}
