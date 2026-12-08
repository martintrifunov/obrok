import { describe, it, expect } from "vitest";
import { resolveAllowedScraperUrl } from "./validateScraperUrl.js";

describe("resolveAllowedScraperUrl", () => {
  it("resolves relative and same-origin HTTPS URLs", () => {
    expect(
      resolveAllowedScraperUrl("files/store.pdf", "https://kam.com.mk/"),
    ).toBe("https://kam.com.mk/files/store.pdf");
    expect(
      resolveAllowedScraperUrl("https://kam.com.mk/a.pdf", "https://kam.com.mk/"),
    ).toBe("https://kam.com.mk/a.pdf");
  });

  it("allows subdomains only when opted in", () => {
    expect(
      resolveAllowedScraperUrl("https://ceni.ramstore.com.mk/1", "https://ramstore.com.mk/", {
        allowSubdomains: true,
      }),
    ).toBe("https://ceni.ramstore.com.mk/1");

    expect(() =>
      resolveAllowedScraperUrl("https://ceni.kam.com.mk/1.pdf", "https://kam.com.mk/"),
    ).toThrow(/Disallowed scraper URL host/);

    // Must not match lookalike suffix domains
    expect(() =>
      resolveAllowedScraperUrl("https://evilramstore.com.mk/1", "https://ramstore.com.mk/", {
        allowSubdomains: true,
      }),
    ).toThrow(/Disallowed scraper URL host/);
  });

  it.each([
    "http://kam.com.mk/1.pdf",
    "file:///etc/passwd",
    "http://169.254.169.254/latest/meta-data/",
    "http://obrok_db:27017/",
    "https://evil.example/1.pdf",
    "//evil.example/1.pdf",
    "javascript:alert(1)",
  ])("rejects unsafe URL %s", (badUrl) => {
    expect(() =>
      resolveAllowedScraperUrl(badUrl, "https://kam.com.mk/"),
    ).toThrow();
  });
});
