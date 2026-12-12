/** Identify the loopback URL operands covered by the inherited download exception. */
import { basename } from "node:path";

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

/** Validate the URL authority and accept the usual schemeless local spelling. */
function isLoopbackUrl(word: string | null | undefined): boolean {
  if (!word || /[\s{}]/.test(word)) return false;
  const schemeless = /^(?:localhost|127\.0\.0\.1)(?:[:/?#]|$)/i.test(word);
  const url = URL.parse(schemeless ? `http://${word}` : word);
  return url?.hostname === "localhost" || url?.hostname === "127.0.0.1";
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
export function _hasInheritedDownloadExemption(argv: readonly (string | null)[]): boolean {
  const [executable, ...args] = argv;
  if (!executable) return false;
  const command = basename(executable);
  if (command !== "curl" && command !== "wget") return false;
  let optionsEnded = false;
  let hasUrl = false;
  for (let index = 0; index < args.length; index++) {
    const word = args[index];
    if (word == null) return false;
    if (!optionsEnded && word === "--") {
      optionsEnded = true;
      continue;
    }
    if (!optionsEnded && command === "curl" && (word === "--url" || word.startsWith("--url="))) {
      if (!isLoopbackUrl(word === "--url" ? args[++index] : word.slice("--url=".length))) return false;
    } else if (!optionsEnded && word.startsWith("-")) {
      const operands = optionOperands(word, DOWNLOAD_OPTIONS[command]);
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
