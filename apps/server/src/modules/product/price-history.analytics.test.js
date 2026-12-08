import { describe, it, expect } from "vitest";
import { summarizePriceHistory } from "./price-history.analytics.js";

const at = (daysAgo) => new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);

describe("summarizePriceHistory", () => {
  it("returns empty summary when there are no observations", () => {
    expect(summarizePriceHistory([])).toMatchObject({
      count: 0,
      currentPrice: null,
      discountStatus: "stable",
    });
  });

  it("detects a real discount when price drops >= 5% from a stable baseline", () => {
    const summary = summarizePriceHistory([
      { price: 100, previousPrice: null, recordedAt: at(30) },
      { price: 80, previousPrice: 100, recordedAt: at(1) },
    ]);

    expect(summary).toMatchObject({
      count: 2,
      currentPrice: 80,
      minPrice: 80,
      maxPrice: 100,
      lastChange: -20,
      lastChangePercent: -20,
      discountStatus: "real-discount",
    });
  });

  it("flags a fake discount when price was inflated shortly before dropping back", () => {
    const summary = summarizePriceHistory([
      { price: 100, previousPrice: null, recordedAt: at(25) },
      { price: 130, previousPrice: 100, recordedAt: at(5) },
      { price: 100, previousPrice: 130, recordedAt: at(1) },
    ]);

    expect(summary.discountStatus).toBe("fake-discount");
    expect(summary.lastChangePercent).toBeCloseTo(-23.1, 1);
  });

  it("still marks a genuine discount if the drop goes meaningfully below the original baseline", () => {
    const summary = summarizePriceHistory([
      { price: 100, previousPrice: null, recordedAt: at(25) },
      { price: 120, previousPrice: 100, recordedAt: at(5) },
      { price: 85, previousPrice: 120, recordedAt: at(1) },
    ]);

    expect(summary.discountStatus).toBe("real-discount");
  });

  it("flags significant price increases", () => {
    const summary = summarizePriceHistory([
      { price: 100, previousPrice: null, recordedAt: at(10) },
      { price: 115, previousPrice: 100, recordedAt: at(1) },
    ]);

    expect(summary.discountStatus).toBe("price-increase");
    expect(summary.lastChangePercent).toBe(15);
  });

  it("does not mix prices from different markets when classifying discounts", () => {
    // Market A stayed at 100 -> 99 (-1%, stable), while Market B had a 130 entry in between.
    const summary = summarizePriceHistory([
      { market: { _id: "mA" }, price: 100, previousPrice: null, recordedAt: at(10) },
      { market: { _id: "mB" }, price: 130, previousPrice: null, recordedAt: at(5) },
      { market: { _id: "mA" }, price: 99, previousPrice: null, recordedAt: at(1) },
    ]);

    expect(summary.discountStatus).toBe("stable");
    expect(summary.previousPrice).toBe(100);
    expect(summary.lastChange).toBe(-1);
  });
});
