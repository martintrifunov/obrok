import { describe, it, expect } from "vitest";
import { sanitizeCsvCell } from "./sanitizeCsvCell.js";

describe("sanitizeCsvCell", () => {
  it("leaves normal text untouched", () => {
    expect(sanitizeCsvCell("Vero 1")).toBe("Vero 1");
    expect(sanitizeCsvCell("Млеко 1Л, 65 ден")).toBe("Млеко 1Л, 65 ден");
    expect(sanitizeCsvCell("")).toBe("");
    expect(sanitizeCsvCell(null)).toBe("");
    expect(sanitizeCsvCell(undefined)).toBe("");
  });

  it.each([
    ["=CMD|' /C calc'!A0", "'=CMD|' /C calc'!A0"],
    ["+1+1", "'+1+1"],
    ["-2+3", "'-2+3"],
    ["@SUM(1+1)", "'@SUM(1+1)"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "'\r=1+1"],
    ["  =1+1", "'  =1+1"],
  ])("prefixes dangerous formula cell %j", (input, expected) => {
    expect(sanitizeCsvCell(input)).toBe(expected);
  });
});
