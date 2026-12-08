import { describe, it, expect } from "vitest";
import { resolveOsrmFootUrl } from "./consts";

describe("resolveOsrmFootUrl", () => {
  it("uses explicit VITE_OSRM_FOOT_URL when provided", () => {
    expect(
      resolveOsrmFootUrl("http://custom:5002/route/v1", "http://localhost:5001/route/v1"),
    ).toBe("http://custom:5002/route/v1");
  });

  it("defaults to localhost:5002 when no env vars are set", () => {
    expect(resolveOsrmFootUrl(undefined, undefined)).toBe(
      "http://localhost:5002/route/v1",
    );
  });

  it("maps dev localhost:5001 car URL to localhost:5002 for walking", () => {
    expect(resolveOsrmFootUrl(undefined, "http://localhost:5001/route/v1")).toBe(
      "http://localhost:5002/route/v1",
    );
    expect(resolveOsrmFootUrl(undefined, "http://127.0.0.1:5001/route/v1")).toBe(
      "http://127.0.0.1:5002/route/v1",
    );
  });

  it("shares the same origin in production so Nginx routes /route/v1/foot/", () => {
    expect(resolveOsrmFootUrl(undefined, "https://obrok.net/route/v1")).toBe(
      "https://obrok.net/route/v1",
    );
  });
});
