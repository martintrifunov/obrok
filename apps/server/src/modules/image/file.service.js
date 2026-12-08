import fs from "fs";
import fsp from "fs/promises";
import path from "path";

const HEADER_BYTES = 12;

/**
 * Sniffs the true image MIME type from a file's magic bytes.
 * Returns null if the bytes don't match JPEG, PNG, or WebP.
 * @param {Buffer} buf
 * @returns {"image/jpeg" | "image/png" | "image/webp" | null}
 */
export const detectImageMimeType = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 3) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
};

export class FileService {
  #uploadsDir;

  constructor(uploadsDir = path.resolve("src/uploads")) {
    this.#uploadsDir = path.resolve(uploadsDir);
  }

  #resolveSafePath(filename) {
    if (typeof filename !== "string" || !filename || path.basename(filename) !== filename) {
      return null;
    }
    const resolved = path.resolve(this.#uploadsDir, filename);
    if (!resolved.startsWith(this.#uploadsDir + path.sep)) {
      return null;
    }
    return resolved;
  }

  async detectMimeType(filename) {
    const filePath = this.#resolveSafePath(filename);
    if (!filePath) return null;

    let handle;
    try {
      handle = await fsp.open(filePath, "r");
      const buf = Buffer.alloc(HEADER_BYTES);
      const { bytesRead } = await handle.read(buf, 0, HEADER_BYTES, 0);
      return detectImageMimeType(buf.subarray(0, bytesRead));
    } catch {
      return null;
    } finally {
      await handle?.close();
    }
  }

  delete(filename) {
    const filePath = this.#resolveSafePath(filename);
    if (!filePath) {
      console.error(`Refusing to delete unsafe filename: ${filename}`);
      return;
    }
    fs.unlink(filePath, (err) => {
      if (err) console.error(`Failed to delete file ${filename}:`, err);
    });
  }

  buildUrl(filename) {
    return `/uploads/${filename}`;
  }
}
