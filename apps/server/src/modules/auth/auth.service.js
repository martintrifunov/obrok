import bcrypt from "bcrypt";
import { UnauthorizedError } from "../../shared/errors/UnauthorizedError.js";
import { hashRefreshToken } from "./token.service.js";

// Concurrent refreshes (two tabs, or PersistLogin racing a 401 retry) send the
// same cookie. The loser must not be treated as token reuse, so a rotated token
// stays redeemable for its successor briefly. In-memory is fine: the API runs
// as a single process.
const ROTATION_GRACE_MS = 15_000;
const MAX_ACTIVE_SESSIONS = 20;
const MAX_RECENT_ROTATIONS = 500;
// Cost-10 bcrypt hash used when a username doesn't exist so login latency
// doesn't reveal whether an account is registered.
const DUMMY_PASSWORD_HASH =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export class AuthService {
  constructor(authRepository, tokenService, { now = () => Date.now() } = {}) {
    this.authRepository = authRepository;
    this.tokenService = tokenService;
    this.now = now;
    this.recentRotations = new Map();
  }

  #rememberRotation(oldTokenHash, newToken) {
    const now = this.now();
    for (const [tokenHash, entry] of this.recentRotations) {
      if (entry.expiresAt <= now) this.recentRotations.delete(tokenHash);
    }
    this.recentRotations.set(oldTokenHash, {
      newToken,
      newTokenHash: hashRefreshToken(newToken),
      expiresAt: now + ROTATION_GRACE_MS,
    });
    if (this.recentRotations.size > MAX_RECENT_ROTATIONS) {
      this.recentRotations.delete(this.recentRotations.keys().next().value);
    }
  }

  async #redeemRecentRotation(oldTokenHash) {
    const entry = this.recentRotations.get(oldTokenHash);
    if (!entry || entry.expiresAt <= this.now()) return null;

    const user = await this.authRepository.findByRefreshToken(entry.newTokenHash);
    if (!user) return null;

    return {
      accessToken: this.tokenService.generateAccessToken(user.username, user.role),
      newRefreshToken: entry.newToken,
    };
  }

  async login(username, password, existingRefreshToken) {
    const user = await this.authRepository.findByUsername(username);
    const match = await bcrypt.compare(
      password,
      user ? user.password : DUMMY_PASSWORD_HASH,
    );
    if (!user || !match) throw new UnauthorizedError();

    const existingHash = existingRefreshToken
      ? hashRefreshToken(existingRefreshToken)
      : null;

    // Build new refresh token array — drop the old cookie token if present
    let refreshTokenArray = !existingHash
      ? user.refreshToken
      : user.refreshToken.filter((rt) => rt !== existingHash);

    // If cookie token exists but isn't in DB it was already used —
    // possible reuse attack, wipe all tokens for this user
    if (existingHash) {
      const tokenOwner =
        await this.authRepository.findByRefreshToken(existingHash);
      if (!tokenOwner) {
        refreshTokenArray = [];
      } else if (tokenOwner.username !== user.username) {
        await this.authRepository.removeRefreshToken(tokenOwner._id, existingHash);
      }
    }

    const accessToken = this.tokenService.generateAccessToken(user.username, user.role);
    const newRefreshToken = this.tokenService.generateRefreshToken(
      user.username,
    );

    user.refreshToken = [
      ...refreshTokenArray,
      hashRefreshToken(newRefreshToken),
    ].slice(-MAX_ACTIVE_SESSIONS);
    await this.authRepository.save(user);

    return { accessToken, newRefreshToken };
  }

  async logout(refreshToken) {
    if (!refreshToken) return;

    const tokenHash = hashRefreshToken(refreshToken);
    const user = await this.authRepository.findByRefreshToken(tokenHash);

    // Token not in DB — still clear the cookie on the controller side
    if (!user) return;

    user.refreshToken = user.refreshToken.filter((rt) => rt !== tokenHash);
    await this.authRepository.save(user);
  }

  async refresh(existingRefreshToken) {
    if (!existingRefreshToken) throw new UnauthorizedError();

    const existingHash = hashRefreshToken(existingRefreshToken);
    const user = await this.authRepository.findByRefreshToken(existingHash);

    if (!user) {
      const graced = await this.#redeemRecentRotation(existingHash);
      if (graced) return graced;

      // Refresh token reuse detected
      try {
        const decoded =
          await this.tokenService.verifyRefreshToken(existingRefreshToken);

        // Token was valid but not in DB — wipe the hacked user's tokens
        const hackedUser = await this.authRepository.findByUsername(
          decoded.username,
        );

        if (hackedUser) {
          await this.authRepository.clearRefreshTokens(hackedUser._id);
        }
      } catch {
        // Invalid token — no further action needed
      }

      throw new UnauthorizedError();
    }

    try {
      const decoded =
        await this.tokenService.verifyRefreshToken(existingRefreshToken);

      // Token valid but username mismatch — tampered token
      if (user.username !== decoded.username) {
        throw new UnauthorizedError();
      }

      const accessToken = this.tokenService.generateAccessToken(
        decoded.username,
        user.role,
      );
      const newRefreshToken = this.tokenService.generateRefreshToken(
        user.username,
      );
      const newHash = hashRefreshToken(newRefreshToken);

      // Atomic swap: pull old token + push new token in one operation.
      // If a concurrent request already consumed this token, updated is null.
      const updated = await this.authRepository.rotateRefreshToken(
        user._id,
        existingHash,
        newHash,
      );
      if (!updated) {
        // Lost the race to a concurrent refresh of the same token.
        const graced = await this.#redeemRecentRotation(existingHash);
        if (graced) return graced;
        throw new UnauthorizedError();
      }

      this.#rememberRotation(existingHash, newRefreshToken);
      return { accessToken, newRefreshToken };
    } catch (err) {
      // Token expired or tampered — remove old token atomically and reject
      await this.authRepository.removeRefreshToken(user._id, existingHash);
      throw err instanceof UnauthorizedError ? err : new UnauthorizedError();
    }
  }
}
