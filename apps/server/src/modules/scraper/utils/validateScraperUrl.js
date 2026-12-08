import net from "net";

const isPrivateIpv4Octets = (a, b) => {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
};

const isPrivateIpv4 = (ip) => {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  return isPrivateIpv4Octets(parts[0], parts[1]);
};

/**
 * Expands any canonical or compressed IPv6 address (including dotted-quad
 * IPv4-mapped forms) into eight 16-bit integer groups. Returns null if invalid.
 * @param {string} rawIp
 * @returns {number[] | null}
 */
const expandIpv6 = (rawIp) => {
  let ip = rawIp.toLowerCase().replace(/^\[|\]$/g, "");
  // Convert trailing dotted-quad IPv4 to two 16-bit hex groups.
  const lastColon = ip.lastIndexOf(":");
  if (lastColon !== -1 && ip.includes(".")) {
    const v4Parts = ip.slice(lastColon + 1).split(".").map(Number);
    if (v4Parts.length !== 4 || v4Parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((v4Parts[0] << 8) | v4Parts[1]).toString(16);
    const lo = ((v4Parts[2] << 8) | v4Parts[3]).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;

  const full = [...left, ...Array(missing).fill("0"), ...right];
  if (full.length !== 8) return null;

  const groups = full.map((part) => (/^[0-9a-f]{1,4}$/.test(part) ? parseInt(part, 16) : -1));
  return groups.some((g) => g < 0) ? null : groups;
};

const isPrivateIpv6 = (rawIp) => {
  const g = expandIpv6(rawIp);
  if (!g) return true;

  const allZeroPrefix = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
  // :: (unspecified) and ::1 (loopback)
  if (allZeroPrefix && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) {
    return true;
  }
  // fe80::/10 (link-local), fc00::/7 (unique local), ff00::/8 (multicast)
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xff00) === 0xff00) {
    return true;
  }
  // ::ffff:0:0/96 (IPv4-mapped), ::/96 (IPv4-compatible), 64:ff9b::/96 (NAT64)
  const isV4Mapped = allZeroPrefix && (g[5] === 0xffff || g[5] === 0);
  const isNat64 = g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0;
  if (isV4Mapped || isNat64) {
    return isPrivateIpv4Octets((g[6] >> 8) & 0xff, g[6] & 0xff);
  }
  return false;
};

/**
 * Checks whether a URL is safe for headless Chromium subresource requests
 * (blocks file://, localhost, private/metadata IPs, and internal Docker hostnames).
 * @param {string} rawUrl
 * @returns {boolean}
 */
export const isSafeExternalUrl = (rawUrl) => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }

    const ipVersion = net.isIP(host);
    if (ipVersion === 4) return !isPrivateIpv4(host);
    if (ipVersion === 6) return !isPrivateIpv6(host);

    // Block single-label internal Docker service hostnames (e.g. obrok_db, obrok_api).
    if (!host.includes(".")) return false;

    return true;
  } catch {
    return false;
  }
};

/**
 * Resolves a scraped URL against a trusted base URL and verifies it stays on
 * HTTPS and within the expected host (or subdomain when `allowSubdomains` is true).
 * Prevents second-order SSRF from compromised external pages.
 *
 * @param {string} rawUrl
 * @param {string} baseUrl
 * @param {{ allowSubdomains?: boolean }} [options]
 * @returns {string}
 */
export const resolveAllowedScraperUrl = (
  rawUrl,
  baseUrl,
  { allowSubdomains = false } = {},
) => {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("Empty scraper URL.");
  }

  const base = new URL(baseUrl);
  const parsed = new URL(rawUrl, base);

  if (parsed.protocol !== "https:") {
    throw new Error(`Disallowed scraper URL protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials in scraper URL are not allowed.");
  }
  if (parsed.port !== base.port) {
    throw new Error(`Disallowed scraper URL port: ${parsed.port}`);
  }

  const expectedHost = base.hostname.toLowerCase();
  const actualHost = parsed.hostname.toLowerCase();
  const hostAllowed =
    actualHost === expectedHost ||
    (allowSubdomains && actualHost.endsWith(`.${expectedHost}`));

  if (!hostAllowed) {
    throw new Error(`Disallowed scraper URL host: ${actualHost}`);
  }

  return parsed.toString();
};
