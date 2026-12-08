import { describe, it, expect, vi, beforeEach } from "vitest";
import { PriceHistoryModel } from "./price-history.model.js";
import { PriceHistoryRepository } from "./price-history.repository.js";

describe("PriceHistoryRepository", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("skips unchanged prices and records only new or changed deltas", async () => {
    const insertMany = vi.spyOn(PriceHistoryModel, "insertMany").mockResolvedValue([]);
    const repo = new PriceHistoryRepository();
    const recordedAt = new Date("2026-02-01T10:00:00Z");

    const result = await repo.recordDeltas(
      [
        { market: "m1", product: "p1", price: 100, previousPrice: 100 }, // unchanged -> skip
        { market: "m1", product: "p2", price: 80, previousPrice: 100 }, // -20% drop -> keep
        { market: "m1", product: "p3", price: 55, previousPrice: null }, // first observation -> keep
      ],
      { recordedAt },
    );

    expect(result).toEqual({ insertedCount: 2 });
    expect(insertMany).toHaveBeenCalledTimes(1);
    const [docs] = insertMany.mock.calls[0];
    expect(docs).toEqual([
      {
        market: "m1",
        product: "p2",
        price: 80,
        previousPrice: 100,
        change: -20,
        changePercent: -20,
        recordedAt,
      },
      {
        market: "m1",
        product: "p3",
        price: 55,
        previousPrice: null,
        change: 0,
        changePercent: null,
        recordedAt,
      },
    ]);
  });

  it("does not hit MongoDB when every entry is unchanged or invalid", async () => {
    const insertMany = vi.spyOn(PriceHistoryModel, "insertMany").mockResolvedValue([]);
    const repo = new PriceHistoryRepository();

    const result = await repo.recordDeltas([
      { market: "m1", product: "p1", price: 50, previousPrice: 50 },
      { market: "m1", product: "p2", price: 0, previousPrice: null },
      { market: "m1", product: "p3", price: Number.NaN, previousPrice: null },
    ]);

    expect(result).toEqual({ insertedCount: 0 });
    expect(insertMany).not.toHaveBeenCalled();
  });
});
