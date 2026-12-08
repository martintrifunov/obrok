import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { FileService, detectImageMimeType } from "./file.service.js";

describe("detectImageMimeType", () => {
  it("detects JPEG, PNG, and WebP magic bytes", () => {
    expect(detectImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectImageMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe("image/png");
    expect(
      detectImageMimeType(Buffer.from("RIFF\x24\x00\x00\x00WEBP", "latin1")),
    ).toBe("image/webp");
  });

  it("rejects SVG, HTML, and arbitrary text", () => {
    expect(detectImageMimeType(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    expect(detectImageMimeType(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(detectImageMimeType(Buffer.from("plain text"))).toBeNull();
    expect(detectImageMimeType(Buffer.alloc(0))).toBeNull();
  });
});

describe("FileService", () => {
  let tmpDir;
  let uploadsDir;
  let sut;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "file-service-"));
    uploadsDir = path.join(tmpDir, "uploads");
    await fs.mkdir(uploadsDir, { recursive: true });
    sut = new FileService(uploadsDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("detects mime type for valid image in uploads dir", async () => {
    await fs.writeFile(
      path.join(uploadsDir, "pic.png"),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    );
    expect(await sut.detectMimeType("pic.png")).toBe("image/png");
  });

  it("refuses path traversal in detectMimeType and delete", async () => {
    const outsideFile = path.join(tmpDir, "secret.png");
    await fs.writeFile(
      outsideFile,
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    expect(await sut.detectMimeType("../secret.png")).toBeNull();
    sut.delete("../secret.png");

    await new Promise((r) => setTimeout(r, 30));
    await expect(fs.access(outsideFile)).resolves.toBeUndefined();
  });
});
