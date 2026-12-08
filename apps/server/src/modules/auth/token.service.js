import crypto from "crypto";
import jwt from "jsonwebtoken";

const JWT_ALGORITHM = "HS256";

/**
 * Hashes a refresh token with SHA-256 before storing or querying in MongoDB
 * so a database dump cannot be used to mint new access tokens.
 * @param {string} token
 * @returns {string}
 */
export const hashRefreshToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export class TokenService {
  generateAccessToken(username, role) {
    return jwt.sign(
      { UserInfo: { username, role } },
      process.env.ACCESS_TOKEN_SECRET,
      { algorithm: JWT_ALGORITHM, expiresIn: "15min" },
    );
  }

  generateRefreshToken(username) {
    return jwt.sign(
      { username, jti: crypto.randomUUID() },
      process.env.REFRESH_TOKEN_SECRET,
      { algorithm: JWT_ALGORITHM, expiresIn: "1d" },
    );
  }

  verifyRefreshToken(token) {
    return new Promise((resolve, reject) => {
      jwt.verify(
        token,
        process.env.REFRESH_TOKEN_SECRET,
        { algorithms: [JWT_ALGORITHM] },
        (err, decoded) => {
          if (err) reject(err);
          else resolve(decoded);
        },
      );
    });
  }

  setRefreshTokenCookie(res, token) {
    res.cookie("jwt", token, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      maxAge: 24 * 60 * 60 * 1000,
    });
  }

  clearRefreshTokenCookie(res) {
    res.clearCookie("jwt", {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    });
  }
}
