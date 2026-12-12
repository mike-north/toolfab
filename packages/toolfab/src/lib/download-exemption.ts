/** Identify the loopback URL operands covered by the inherited download exception. */
import { basename } from "node:path";

import { _optionSpelling, type _RuntimeWord } from "./runtime-word.js";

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
      "--anyauth", "--append", "--basic", "--ca-native", "--cert-status", "--compressed", "--compressed-ssh",
      "--create-dirs", "--crlf", "--digest", "--disable", "--disable-eprt", "--disable-epsv",
      "--disallow-username-in-url", "--doh-cert-status", "--doh-insecure", "--dump-ca-embed", "--fail",
      "--fail-early", "--fail-with-body", "--false-start", "--form-escape", "--ftp-create-dirs", "--ftp-pasv",
      "--ftp-pret", "--ftp-skip-pasv-ip", "--ftp-ssl-ccc", "--ftp-ssl-control", "--get", "--globoff",
      "--haproxy-protocol", "--head", "--http0.9", "--http1.0", "--http1.1", "--http2",
      "--http2-prior-knowledge", "--http3", "--http3-only", "--ignore-content-length", "--include",
      "--insecure", "--ipv4", "--ipv6", "--junk-session-cookies", "--list-only", "--location",
      "--location-trusted", "--mail-rcpt-allowfails", "--manual", "--mptcp", "--negotiate",
      "--netrc", "--netrc-optional", "--next", "--no-alpn", "--no-buffer", "--no-clobber", "--no-keepalive",
      "--no-npn", "--no-progress-meter", "--no-sessionid", "--ntlm", "--ntlm-wb", "--parallel",
      "--parallel-immediate", "--path-as-is", "--post301", "--post302", "--post303", "--progress-bar",
      "--proxy-anyauth", "--proxy-basic", "--proxy-ca-native", "--proxy-digest", "--proxy-http2",
      "--proxy-insecure", "--proxy-negotiate", "--proxy-ntlm", "--proxy-ssl-allow-beast",
      "--proxy-ssl-auto-client-cert", "--proxy-tlsv1", "--proxytunnel", "--raw", "--remote-header-name",
      "--remote-name", "--remote-name-all", "--remote-time", "--remove-on-error", "--retry-all-errors",
      "--retry-connrefused", "--sasl-ir", "--show-error", "--show-headers", "--silent", "--skip-existing",
      "--socks5-basic", "--socks5-gssapi", "--socks5-gssapi-nec", "--ssl", "--ssl-allow-beast",
      "--ssl-auto-client-cert", "--ssl-no-revoke", "--ssl-reqd", "--ssl-revoke-best-effort", "--sslv2",
      "--sslv3", "--styled-output", "--suppress-connect-headers", "--tcp-fastopen", "--tcp-nodelay",
      "--tftp-no-options", "--tls-earlydata", "--tlsv1", "--tlsv1.0", "--tlsv1.1", "--tlsv1.2", "--tlsv1.3",
      "--tr-encoding", "--trace-ids", "--trace-time", "--use-ascii", "--verbose", "--version", "--xattr", "-a",
      "-q", "-f", "-G", "-g", "-I", "-0", "-k", "-4", "-6", "-j", "-l", "-L", "-M", "-n", "-:", "-N", "-Z",
      "-#", "-p", "-J", "-O", "-R", "-S", "-i", "-s", "-2", "-3", "-1", "-B", "-v", "-V",
    ]),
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

/** The scheme, when written, is outside the authority curl uses to name the host. */
const URL_SCHEME = /^[a-z][\da-z+.-]*:\/\//i;

/**
 * Check the URL authority, including the usual schemeless local spelling.
 * Curl glob syntax in the path or query leaves the authority unchanged.
 * A sample value lets a runtime port participate in the same authority check.
 */
function isLoopbackUrl(word: string | _RuntimeWord | null | undefined): boolean {
  if (!word) return false;
  if (typeof word !== "string" && !LOOPBACK_URL_PREFIX.test(word.fragments[0] ?? "")) return false;
  const text = typeof word === "string" ? word : word.fragments.join("1");
  const scheme = URL_SCHEME.exec(text)?.[0] ?? "";
  const schemeless = /^(?:localhost|127\.0\.0\.1)(?:[:/?#]|$)/i.test(text);
  if (!scheme && !schemeless) return false;
  const authority = text.slice(scheme.length).split(/[/?#]/, 1)[0];
  if (!authority || /[\s{}\\]/.test(authority)) return false;
  const url = URL.parse(`${scheme || "http://"}${authority}`);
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
