import { describe, it, expect, vi, beforeAll } from "vitest";
import jwt from "jsonwebtoken";
import { TokenService, hashRefreshToken } from "./token.service.js";

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET = "test-access-secret";
  process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret";
});

describe("TokenService", () => {
  const sut = new TokenService();

  it("mints unique refresh tokens with jti even within the same second", () => {
    const t1 = sut.generateRefreshToken("admin");
    const t2 = sut.generateRefreshToken("admin");
    expect(t1).not.toBe(t2);
    expect(hashRefreshToken(t1)).not.toBe(t1);
    expect(hashRefreshToken(t1)).toHaveLength(64);
  });

  it("rejects refresh tokens signed with non-HS256 algorithms", async () => {
    const token = jwt.sign({ username: "admin" }, process.env.REFRESH_TOKEN_SECRET, {
      algorithm: "HS384",
    });
    await expect(sut.verifyRefreshToken(token)).rejects.toThrow();
  });

  it("scopes refresh cookie to /api and clears both /api and legacy / paths", () => {
    const res = { cookie: vi.fn(), clearCookie: vi.fn() };
    sut.setRefreshTokenCookie(res, "tok");
    expect(res.cookie).toHaveBeenCalledWith(
      "jwt",
      "tok",
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        path: "/api",
      }),
    );

    sut.clearRefreshTokenCookie(res);
    expect(res.clearCookie).toHaveBeenCalledWith(
      "jwt",
      expect.objectContaining({ path: "/api" }),
    );
    expect(res.clearCookie).toHaveBeenCalledWith(
      "jwt",
      expect.objectContaining({ path: "/" }),
    );
  });
});
