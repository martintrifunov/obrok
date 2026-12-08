import { describe, it, expect } from "vitest";
import {
  resolveAllowedScraperUrl,
  isSafeExternalUrl,
} from "./validateScraperUrl.js";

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
    "https://user:pass@kam.com.mk/1.pdf",
    "https://kam.com.mk:8443/1.pdf",
  ])("rejects unsafe URL %s", (badUrl) => {
    expect(() =>
      resolveAllowedScraperUrl(badUrl, "https://kam.com.mk/"),
    ).toThrow();
  });
});

describe("isSafeExternalUrl", () => {
  it("allows public external HTTP(S) URLs", () => {
    expect(isSafeExternalUrl("https://ramstore.com.mk/marketi/")).toBe(true);
    expect(isSafeExternalUrl("https://cdn.jsdelivr.net/npm/jquery.js")).toBe(true);
  });

  it.each([
    "file:///etc/passwd",
    "http://localhost:5000/api/chains",
    "http://127.0.0.1:27017/",
    "http://[::1]:5000/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:169.254.169.254]/latest/meta-data/",
    "http://[::ffff:10.0.0.1]/",
    "http://[64:ff9b::127.0.0.1]/",
    "http://[fe90::1]/",
    "http://[fd12:3456::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.1/",
    "http://172.18.0.2:5000/",
    "http://192.168.1.1/",
    "http://obrok_db:27017/",
    "http://obrok_api:5000/api/flags",
    "http://obrok_osrm:5001/route/v1/foot/21,42;21,42",
    "https://user:pass@example.com/",
    "data:text/html,<script>alert(1)</script>",
  ])("blocks internal or unsafe Puppeteer URL %s", (url) => {
    expect(isSafeExternalUrl(url)).toBe(false);
  });
});
