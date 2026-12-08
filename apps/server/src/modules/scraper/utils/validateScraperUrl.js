import net from "net";

const isPrivateIpv4 = (ip) => {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
};

const isPrivateIpv6 = (rawIp) => {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, "");
  if (ip === "::1" || ip === "::" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
    return true;
  }
  const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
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
