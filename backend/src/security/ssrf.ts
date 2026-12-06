import dns from "node:dns/promises";
import net from "node:net";

const ALLOWED_OUTBOUND_HOSTS = new Set<string>([
  "challenges.cloudflare.com",
  "api.pwnedpasswords.com",
  "api.msg91.com",
  "api.gupshup.io",
  "api.resend.com",
  "api.zeptomail.in",
]);

export function registerAllowedTeamAccessHost(teamDomain: string | undefined): string | null {
  if (!teamDomain) return null;
  try {
    const url = teamDomain.startsWith("http") ? new URL(teamDomain) : new URL(`https://${teamDomain}`);
    if (url.protocol !== "https:") return null;
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.toLowerCase();
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split(".").map(Number);
    const [a, b] = parts;
    if (a === undefined || b === undefined) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(cleaned)) {
    if (cleaned === "::" || cleaned === "::1") return true;
    if (cleaned.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(cleaned.slice(7));
    }
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true; // ULA
    if (cleaned.startsWith("fe80") || cleaned.startsWith("ff")) return true; // link-local / multicast
    return false;
  }
  return true;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

const defaultLookup: DnsLookupFn = async (hostname: string) => {
  return dns.lookup(hostname, { all: true, verbatim: true });
};

export interface SafeFetchOptions extends RequestInit {
  extraAllowedHosts?: string[];
  lookup?: DnsLookupFn;
  fetchImpl?: typeof fetch;
  maxRedirects?: number;
}

export async function validateOutboundUrl(
  rawUrl: string,
  options: Pick<SafeFetchOptions, "extraAllowedHosts" | "lookup"> = {},
): Promise<URL> {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:") {
    throw new Error(`SSRF block: only HTTPS outbound requests are allowed (${url.protocol})`);
  }
  if (url.username || url.password) {
    throw new Error("SSRF block: credentials in URL are forbidden");
  }

  const host = url.hostname.toLowerCase();
  if (net.isIP(host)) {
    throw new Error("SSRF block: raw IP addresses are not allowlisted");
  }

  const allowlist = new Set(ALLOWED_OUTBOUND_HOSTS);
  for (const h of options.extraAllowedHosts ?? []) {
    allowlist.add(h.toLowerCase());
  }
  if (!allowlist.has(host)) {
    throw new Error(`SSRF block: host '${host}' is not in the outbound allowlist`);
  }

  const lookup = options.lookup ?? defaultLookup;
  const records = await lookup(host);
  if (records.length === 0) {
    throw new Error(`SSRF block: DNS resolution returned no addresses for '${host}'`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`SSRF block: host '${host}' resolved to disallowed IP ${rec.address}`);
    }
  }
  return url;
}

export async function safeOutboundFetch(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 3;
  const fetchImpl = options.fetchImpl ?? fetch;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    await validateOutboundUrl(currentUrl, options);
    const res = await fetchImpl(currentUrl, {
      ...options,
      redirect: "manual",
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) {
        throw new Error("SSRF block: redirect response missing Location header");
      }
      if (hop === maxRedirects) {
        throw new Error("SSRF block: too many redirects");
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }

    return res;
  }

  throw new Error("SSRF block: exceeded redirect hops");
}
