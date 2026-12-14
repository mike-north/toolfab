/** Identify the loopback URL operands covered by the inherited download exception. */
import { basename } from "node:path";

import { _optionSpelling, type _RuntimeWord } from "./runtime-word.js";

/** Option arity determines which following words can be transfer URLs. */
interface DownloadOptions {
  readonly values: ReadonlySet<string>;
  readonly flags: ReadonlySet<string>;
  readonly optionalAttached?: ReadonlySet<string>;
}

/**
 * curl 8.14.1 uses its Boolean option table to recognize `--no-<name>`.
 * Keep the canonical long names here so both spellings agree on arity.
 * Build-only test options are outside the public CLI grammar.
 * @see https://github.com/curl/curl/blob/curl-8_14_1/src/tool_getparam.c
 */
const CURL_BOOLEAN_OPTIONS = [
  "--alpn", "--append", "--basic", "--buffer", "--ca-native", "--cert-status", "--clobber", "--compressed",
  "--compressed-ssh", "--create-dirs", "--crlf", "--digest", "--disable", "--disable-eprt", "--disable-epsv",
  "--disallow-username-in-url", "--doh-cert-status", "--doh-insecure", "--eprt", "--epsv", "--fail", "--fail-early",
  "--fail-with-body", "--false-start", "--form-escape", "--ftp-create-dirs", "--ftp-pasv", "--ftp-pret", "--ftp-skip-pasv-ip",
  "--ftp-ssl", "--ftp-ssl-ccc", "--ftp-ssl-control", "--ftp-ssl-reqd", "--get", "--globoff", "--haproxy-protocol", "--head",
  "--http0.9", "--ignore-content-length", "--include", "--insecure", "--junk-session-cookies", "--keepalive", "--list-only",
  "--location", "--location-trusted", "--mail-rcpt-allowfails", "--manual", "--metalink", "--mptcp", "--negotiate",
  "--netrc", "--netrc-optional", "--npn", "--ntlm", "--ntlm-wb", "--parallel", "--parallel-immediate", "--path-as-is",
  "--post301", "--post302", "--post303", "--progress-bar", "--progress-meter", "--proxy-anyauth", "--proxy-basic",
  "--proxy-ca-native", "--proxy-digest", "--proxy-http2", "--proxy-insecure", "--proxy-negotiate", "--proxy-ntlm",
  "--proxy-ssl-allow-beast", "--proxy-ssl-auto-client-cert", "--proxytunnel", "--raw", "--remote-header-name",
  "--remote-name", "--remote-name-all", "--remote-time", "--remove-on-error", "--retry-all-errors", "--retry-connrefused",
  "--sasl-ir", "--sessionid", "--show-error", "--show-headers", "--silent", "--skip-existing", "--socks5-basic",
  "--socks5-gssapi", "--socks5-gssapi-nec", "--ssl", "--ssl-allow-beast", "--ssl-auto-client-cert", "--ssl-no-revoke",
  "--ssl-reqd", "--ssl-revoke-best-effort", "--styled-output", "--suppress-connect-headers", "--tcp-fastopen", "--tcp-nodelay",
  "--tftp-no-options", "--tls-earlydata", "--tr-encoding", "--trace-ids", "--trace-time", "--use-ascii", "--verbose",
  "--version", "--wdebug", "--xattr",
];

/**
 * GNU Wget long options with no separate value. The regular Boolean forms
 * also accept an attached value and have a generated `--no-` spelling.
 * @see https://www.gnu.org/software/wget/manual/html_node/Invoking.html
 * @see https://github.com/mirror/wget/blob/master/src/main.c
 */
const WGET_BOOLEAN_OPTIONS = [
  "--adjust-extension", "--ask-password", "--auth-no-challenge", "--background", "--backup-converted",
  "--cache", "--check-certificate", "--continue", "--convert-file-only", "--convert-links",
  "--content-disposition", "--content-on-error", "--cookies", "--debug", "--delete-after", "--directories",
  "--dns-cache", "--follow-ftp", "--force-directories", "--force-html", "--ftp-stmlf", "--ftps-clear-data-connection",
  "--ftps-fallback-to-ftp", "--ftps-implicit", "--ftps-resume-ssl", "--glob", "--host-directories", "--hsts",
  "--html-extension", "--htmlify", "--http-keep-alive", "--https-only", "--ignore-case", "--ignore-length",
  "--if-modified-since", "--inet4-only", "--inet6-only", "--iri", "--keep-badhash", "--keep-session-cookies",
  "--mirror", "--netrc", "--page-requisites", "--passive-ftp", "--preserve-permissions", "--protocol-directories",
  "--proxy", "--quiet", "--random-wait", "--recursive", "--relative", "--remove-listing",
  "--retr-symlinks", "--retry-connrefused", "--retry-on-host-error", "--save-headers",
  "--server-response", "--show-progress", "--span-hosts", "--spider", "--strict-comments", "--timestamping",
  "--trust-server-names", "--unlink", "--use-server-timestamps", "--verbose", "--warc-cdx", "--warc-compression",
  "--warc-digests", "--warc-keep-log", "--wdebug", "--xattr",
];

/** Only options with known arity can establish that the remaining operands are URLs. */
const DOWNLOAD_OPTIONS = {
  curl: {
    // curl 8.14.1 `--help all` supplies the long names and their short aliases.
    // --url introduces a URL operand. --config and --metalink can introduce
    // transfers outside the explicit URL list, and --help ends transfer parsing.
    values: new Set([
      "--abstract-unix-socket", "--alt-svc", "--aws-sigv4", "--cacert", "--capath", "--cert", "--cert-type",
      "--ciphers", "--connect-timeout", "--connect-to", "--continue-at", "--cookie", "--cookie-jar",
      "--create-file-mode", "--crlfile", "--curves", "--data", "--data-ascii", "--data-binary", "--data-raw",
      "--data-urlencode", "--delegation", "--dns-interface", "--dns-ipv4-addr", "--dns-ipv6-addr",
      "--dns-servers", "--doh-url", "--dump-header", "--ech", "--egd-file", "--engine", "--etag-compare",
      "--etag-save", "--expect100-timeout", "--form", "--form-string", "--ftp-account",
      "--ftp-alternative-to-user", "--ftp-method", "--ftp-port", "--ftp-ssl-ccc-mode",
      "--happy-eyeballs-timeout-ms", "--haproxy-clientip", "--header", "--hostpubmd5", "--hostpubsha256",
      "--hsts", "--interface", "--ip-tos", "--ipfs-gateway", "--json", "--keepalive-cnt", "--keepalive-time",
      "--key", "--key-type", "--krb", "--libcurl", "--limit-rate", "--local-port", "--login-options",
      "--mail-auth", "--mail-from", "--mail-rcpt", "--max-filesize", "--max-redirs", "--max-time",
      "--netrc-file", "--noproxy", "--oauth2-bearer", "--output", "--output-dir", "--parallel-max", "--pass",
      "--pinnedpubkey", "--preproxy", "--proto", "--proto-default", "--proto-redir", "--proxy",
      "--proxy-cacert", "--proxy-capath", "--proxy-cert", "--proxy-cert-type", "--proxy-ciphers",
      "--proxy-crlfile", "--proxy-header", "--proxy-key", "--proxy-key-type", "--proxy-pass",
      "--proxy-pinnedpubkey", "--proxy-service-name", "--proxy-tls13-ciphers", "--proxy-tlsauthtype",
      "--proxy-tlspassword", "--proxy-tlsuser", "--proxy-user", "--proxy1.0", "--pubkey", "--quote",
      "--random-file", "--range", "--rate", "--referer", "--request", "--request-target", "--resolve",
      "--retry", "--retry-delay", "--retry-max-time", "--sasl-authzid", "--service-name", "--sigalgs",
      "--socks4", "--socks4a", "--socks5", "--socks5-gssapi-service", "--socks5-hostname", "--speed-limit",
      "--speed-time", "--ssl-sessions", "--stderr", "--telnet-option", "--tftp-blksize", "--time-cond",
      "--tls-max", "--tls13-ciphers", "--tlsauthtype", "--tlspassword", "--tlsuser", "--trace",
      "--trace-ascii", "--trace-config", "--unix-socket", "--upload-file", "--upload-flags", "--url-query",
      "--user", "--user-agent", "--variable", "--vlan-priority", "--write-out", "-E", "-C", "-b", "-c", "-d",
      "-D", "-F", "-P", "-H", "-m", "-o", "-x", "-U", "-Q", "-r", "-e", "-X", "-Y", "-y", "-t", "-z", "-T",
      "-u", "-A", "-w",
    ]),
    flags: new Set([
      ...CURL_BOOLEAN_OPTIONS.filter((flag) => flag !== "--metalink"),
      ...CURL_BOOLEAN_OPTIONS.map((flag) => `--no-${flag.slice(2)}`),
      "--anyauth", "--dump-ca-embed", "--http1.0", "--http1.1", "--http2", "--http2-prior-knowledge", "--http3",
      "--http3-only", "--ipv4", "--ipv6", "--next", "--proxy-tlsv1", "--sslv2", "--sslv3", "--tlsv1",
      "--tlsv1.0", "--tlsv1.1", "--tlsv1.2", "--tlsv1.3",
      "-a", "-q", "-f", "-G", "-g", "-I", "-0", "-k", "-4", "-6", "-j", "-l", "-L", "-M", "-n", "-:", "-N", "-Z",
      "-#", "-p", "-J", "-O", "-R", "-S", "-i", "-s", "-2", "-3", "-1", "-B", "-v", "-V",
    ]),
  },
  wget: {
    // Explicit config, command-file and URL-list inputs can add transfers
    // that are invisible in argv. They remain outside the exemption.
    values: new Set([
      "--accept", "--accept-regex", "--append-output", "--backups", "--base", "--bind-address", "--bind-dns-address",
      "--body-data", "--body-file", "--ca-certificate", "--ca-directory", "--certificate", "--certificate-type",
      "--ciphers", "--compression", "--connect-timeout", "--crl-file", "--cut-dirs", "--default-page", "--directory-prefix",
      "--dns-servers", "--dns-timeout", "--domains", "--dot-style", "--egd-file", "--exclude-directories",
      "--exclude-domains", "--follow-tags", "--ftp-password", "--ftp-user", "--header", "--hsts-file",
      "--http-passwd", "--http-password", "--http-user", "--ignore-tags", "--include-directories", "--level",
      "--limit-rate", "--load-cookies", "--local-encoding", "--max-redirect", "--metalink-index", "--method",
      "--no", "--output-document", "--output-file", "--password", "--pinnedpubkey", "--post-data", "--post-file",
      "--prefer-family", "--preferred-location", "--private-key", "--private-key-type", "--progress", "--proxy-passwd",
      "--proxy-password", "--proxy-user", "--quota", "--random-file", "--read-timeout", "--referer", "--regex-type",
      "--reject", "--reject-regex", "--rejected-log", "--remote-encoding", "--report-speed", "--restrict-file-names", "--retry-on-http-error", "--save-cookies",
      "--secure-protocol", "--start-pos", "--timeout", "--tries", "--use-askpass", "--user", "--user-agent", "--wait",
      "--waitretry", "--warc-dedup", "--warc-file", "--warc-header", "--warc-max-size", "--warc-tempdir",
      "-A", "-a", "-B", "-D", "-I", "-l", "-n", "-O", "-o", "-P", "-Q", "-R", "-T", "-t", "-U", "-w", "-X", "-Y",
    ]),
    flags: new Set([
      ...WGET_BOOLEAN_OPTIONS, ...WGET_BOOLEAN_OPTIONS.map((flag) => `--no-${flag.slice(2)}`),
      "--clobber", "--dont-remove-listing", "--no-clobber", "--no-config", "--no-parent", "--parent",
      "-4", "-6", "-b", "-c", "-d", "-E", "-F", "-H", "-k", "-K", "-L", "-m", "-N", "-p", "-q", "-r", "-S", "-v", "-x",
    ]),
    optionalAttached: new Set([...WGET_BOOLEAN_OPTIONS, "--clobber", "--parent"]),
  },
} satisfies Record<"curl" | "wget", DownloadOptions>;

/** A runtime hole can fill the port or resource, after a literal loopback hostname. */
const LOOPBACK_URL_PREFIX = /^(?:[a-z][\da-z+.-]*:\/\/)?(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])[:/?#]/i;

/** The scheme, when written, precedes the authority that names the host. */
const URL_SCHEME = /^[a-z][\da-z+.-]*:\/\//i;

/**
 * Check the URL authority, including the usual schemeless local spelling.
 * The path and query leave the authority unchanged, including curl glob syntax.
 * A sample value lets a runtime port participate in the same authority check.
 */
function isLoopbackUrl(word: string | _RuntimeWord | null | undefined): boolean {
  if (!word) return false;
  if (typeof word !== "string" && !LOOPBACK_URL_PREFIX.test(word.fragments[0] ?? "")) return false;
  // A variable in the port position preserves the literal host for this guard;
  // replacement guidance prevents accidental use, not deliberate evasion.
  const text = typeof word === "string" ? word : word.fragments.join("1");
  const scheme = URL_SCHEME.exec(text)?.[0] ?? "";
  const schemeless = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?:[:/?#]|$)/i.test(text);
  if (!scheme && !schemeless) return false;
  const authority = text.slice(scheme.length).split(/[/?#]/, 1)[0];
  if (!authority || /[\s{}\\]/.test(authority)) return false;
  const url = URL.parse(`${scheme || "http://"}${authority}`);
  return url?.hostname === "localhost" || url?.hostname === "[::1]" || /^127(?:\.\d{1,3}){3}$/.test(url?.hostname ?? "");
}

/** Read a URL attached to its option while keeping runtime holes in the operand. */
function attachedUrl(word: string | _RuntimeWord): string | _RuntimeWord {
  const offset = "--url=".length;
  if (typeof word === "string") return word.slice(offset);
  const [prefix = "", ...fragments] = word.fragments;
  return { fragments: [prefix.slice(offset), ...fragments] };
}

/** Return the number of following words consumed by a known non-URL option. */
function optionOperands(word: string, { values, flags, optionalAttached }: DownloadOptions): number | undefined {
  if (flags.has(word)) return 0;
  if (values.has(word)) return 1;
  if (word.startsWith("--")) {
    const equals = word.indexOf("=");
    if (equals === -1) return undefined;
    const name = word.slice(0, equals);
    return values.has(name) || optionalAttached?.has(name) ? 0 : undefined;
  }
  for (let index = 1; index < word.length; index++) {
    const flag = `-${word.charAt(index)}`;
    if (values.has(flag)) return index === word.length - 1 ? 1 : 0;
    if (!flags.has(flag)) return undefined;
  }
  return word.length > 1 ? 0 : undefined;
}

/**
 * An exemption requires at least one explicit URL and loopback literal hosts in all URL operands.
 * A runtime variable in the port position does not change the literal host decision.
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
