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
