import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("puppeteer", () => {
  const page = {
    setDefaultNavigationTimeout: vi.fn(),
    setDefaultTimeout: vi.fn(),
    setRequestInterception: vi.fn(),
    on: vi.fn(),
    close: vi.fn().mockResolvedValue(),
  };
  return {
    default: {
      launch: vi.fn().mockResolvedValue({
        newPage: vi.fn().mockResolvedValue(page),
        close: vi.fn().mockResolvedValue(),
      }),
    },
  };
});

const { ScraperService } = await import("./scraper.service.js");

const marketDoc = { _id: "m1", name: "Vero 1", location: [42, 21.4], lastScrapedUpdate: null };

const makeRepos = ({ previousCount, chainMarkets = [marketDoc] }) => ({
  chain: { findByName: vi.fn().mockResolvedValue({ _id: "c1" }), create: vi.fn() },
  market: {
    findByName: vi.fn().mockResolvedValue(marketDoc),
    findByChain: vi.fn().mockResolvedValue(chainMarkets),
    create: vi.fn(),
    save: vi.fn(),
    findScrapedIds: vi.fn().mockResolvedValue(["m1"]),
  },
  product: {
    bulkUpsertProducts: vi.fn(async (products) => new Map(products.map((p) => [p.title, `p-${p.title}`]))),
    findAdminEditedIds: vi.fn().mockResolvedValue(["admin-product"]),
  },
  marketProduct: {
    bulkUpsert: vi.fn(),
    countSeenInLatestScrape: vi.fn().mockResolvedValue(previousCount),
    deleteUnseenSince: vi.fn().mockResolvedValue({ deletedCount: 3 }),
    findUnseenProductIds: vi.fn().mockResolvedValue(["gone-1", "gone-2"]),
    backfillLastSeen: vi.fn().mockResolvedValue({ stamped: 0, adminOwned: 0 }),
    findScrapedProductIdsByMarkets: vi.fn().mockResolvedValue(["closed-1"]),
    deleteScrapedByMarkets: vi.fn().mockResolvedValue({ deletedCount: 7 }),
  },
  image: { findByTitle: vi.fn().mockResolvedValue({ _id: "img" }) },
  geocoder: { geocode: vi.fn() },
  orphans: {
    removeOrphans: vi.fn().mockResolvedValue(2),
    sweep: vi.fn().mockResolvedValue(0),
  },
});

const products = (n) =>
  Array.from({ length: n }, (_, i) => ({ title: `P${i}`, price: 10 + i, category: "Општо" }));

const makeScraper = (result) => ({
  constructor: { name: "TestScraper" },
  chainName: "Vero",
  chainImageKey: "vero",
  geocodeSuffix: "Македонија",
  fetchMarkets: vi.fn().mockResolvedValue([{ name: "Vero 1", address: "", pricelistUrl: "u" }]),
  fetchProducts: vi.fn().mockResolvedValue(result),
});

const run = async ({ previousCount, result, chainMarkets }) => {
  const repos = makeRepos({ previousCount, chainMarkets });
  const sut = new ScraperService(
    repos.chain,
    repos.market,
    repos.product,
    repos.marketProduct,
    repos.image,
    repos.geocoder,
    repos.orphans,
  );
  await sut.runForMarket(makeScraper(result));
  return { repos, sut };
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("ScraperService stale price cleanup", () => {
  it("stamps seen rows and deletes the store's unseen ones after a complete scrape", async () => {
    const { repos } = await run({
      previousCount: 10,
      result: { upToDate: false, products: products(8), newUpdateDate: new Date() },
    });

    const [, { seenAt }] = repos.marketProduct.bulkUpsert.mock.calls[0];
    expect(seenAt).toBeInstanceOf(Date);
    expect(repos.marketProduct.deleteUnseenSince).toHaveBeenCalledWith("m1", seenAt);
  });

  it("keeps unseen rows when the scraper reports an incomplete run", async () => {
    const { repos } = await run({
      previousCount: 10,
      result: { upToDate: false, products: products(8), complete: false },
    });

    expect(repos.marketProduct.bulkUpsert).toHaveBeenCalled();
    expect(repos.marketProduct.deleteUnseenSince).not.toHaveBeenCalled();
  });

  it("keeps unseen rows when the store shrank by more than half since the last scrape", async () => {
    const { repos } = await run({
      previousCount: 900,
      result: { upToDate: false, products: products(40), newUpdateDate: new Date() },
    });

    expect(repos.marketProduct.deleteUnseenSince).not.toHaveBeenCalled();
  });

  it("cleans up a store's first scrape, when nothing was known before", async () => {
    const { repos } = await run({
      previousCount: 0,
      result: { upToDate: false, products: products(5), newUpdateDate: new Date() },
    });

    expect(repos.marketProduct.deleteUnseenSince).toHaveBeenCalled();
  });

  it("saves one price per title, the last one listed", async () => {
    const { repos } = await run({
      previousCount: 0,
      result: {
        upToDate: false,
        products: [
          { title: "DUPE", price: 100, category: "Општо" },
          { title: "UNIQUE", price: 50, category: "Општо" },
          { title: "DUPE", price: 120, category: "Општо" },
        ],
        newUpdateDate: new Date(),
      },
    });

    const [rows] = repos.marketProduct.bulkUpsert.mock.calls[0];
    expect(rows).toEqual([
      { market: "m1", product: "p-DUPE", price: 120 },
      { market: "m1", product: "p-UNIQUE", price: 50 },
    ]);
  });

  it("does nothing when the pricelist is unchanged", async () => {
    const { repos } = await run({ previousCount: 10, result: { upToDate: true } });

    expect(repos.marketProduct.bulkUpsert).not.toHaveBeenCalled();
    expect(repos.marketProduct.deleteUnseenSince).not.toHaveBeenCalled();
  });

  it("backfills legacy rows once per process, excluding admin-edited products", async () => {
    const { repos, sut } = await run({
      previousCount: 10,
      result: { upToDate: true },
    });
    await sut.runForMarket(makeScraper({ upToDate: true }));

    expect(repos.marketProduct.backfillLastSeen).toHaveBeenCalledTimes(1);
    expect(repos.marketProduct.backfillLastSeen).toHaveBeenCalledWith({
      scrapedMarketIds: ["m1"],
      adminProductIds: ["admin-product"],
    });
  });

  it("removes products that lost their last price once the chain's run is done", async () => {
    const { repos } = await run({
      previousCount: 10,
      result: { upToDate: false, products: products(8), newUpdateDate: new Date() },
    });

    const [candidates] = repos.orphans.removeOrphans.mock.calls[0];
    expect([...candidates]).toEqual(["gone-1", "gone-2"]);
  });

  it("doesn't look for orphans when no prices were removed", async () => {
    const { repos } = await run({
      previousCount: 900,
      result: { upToDate: false, products: products(40), newUpdateDate: new Date() },
    });

    expect(repos.orphans.removeOrphans).not.toHaveBeenCalled();
  });

  it("sweeps existing orphans once per process", async () => {
    const { repos, sut } = await run({ previousCount: 10, result: { upToDate: true } });
    await sut.runForMarket(makeScraper({ upToDate: true }));
    await sut.sweepOrphanProducts();

    expect(repos.orphans.sweep).toHaveBeenCalledTimes(1);
  });
});

describe("stores that leave the chain's list", () => {
  const unchanged = { upToDate: true };

  it("removes the scraped prices of a store no longer listed", async () => {
    const closed = { _id: "m2", name: "Vero 2" };
    const { repos } = await run({ previousCount: 0, result: unchanged, chainMarkets: [marketDoc, closed] });

    expect(repos.marketProduct.deleteScrapedByMarkets).toHaveBeenCalledWith(["m2"]);
    expect(repos.orphans.removeOrphans).toHaveBeenCalledWith(new Set(["closed-1"]));
  });

  it("leaves everything alone when the list looks broken", async () => {
    const others = ["m2", "m3", "m4"].map((id) => ({ _id: id, name: id }));
    const { repos } = await run({ previousCount: 0, result: unchanged, chainMarkets: [marketDoc, ...others] });

    expect(repos.marketProduct.deleteScrapedByMarkets).not.toHaveBeenCalled();
  });

  it("does nothing when every known store is listed", async () => {
    const { repos } = await run({ previousCount: 0, result: unchanged });

    expect(repos.marketProduct.deleteScrapedByMarkets).not.toHaveBeenCalled();
  });
});

describe("ScraperService price history deltas", () => {
  it("reads existing prices before bulkUpsert and passes them to priceHistoryRepository.recordDeltas", async () => {
    const repos = makeRepos({ previousCount: 2 });
    repos.marketProduct.findPricesByMarket = vi
      .fn()
      .mockResolvedValue(new Map([["p-P0", 10], ["p-P1", 15]]));
    const priceHistory = { recordDeltas: vi.fn().mockResolvedValue({ insertedCount: 1 }) };

    const sut = new ScraperService(
      repos.chain,
      repos.market,
      repos.product,
      repos.marketProduct,
      repos.image,
      repos.geocoder,
      repos.orphans,
      priceHistory,
    );

    await sut.runForMarket(
      makeScraper({
        upToDate: false,
        products: [
          { title: "P0", price: 10, category: "Општо" },
          { title: "P1", price: 12, category: "Општо" },
          { title: "P2", price: 25, category: "Општо" },
        ],
        newUpdateDate: new Date(),
      }),
    );

    expect(repos.marketProduct.findPricesByMarket).toHaveBeenCalledWith("m1");
    expect(priceHistory.recordDeltas).toHaveBeenCalledTimes(1);
    const [deltas, opts] = priceHistory.recordDeltas.mock.calls[0];
    expect(opts.recordedAt).toBeInstanceOf(Date);
    expect(deltas).toEqual([
      { market: "m1", product: "p-P0", price: 10, previousPrice: 10 },
      { market: "m1", product: "p-P1", price: 12, previousPrice: 15 },
      { market: "m1", product: "p-P2", price: 25, previousPrice: null },
    ]);
  });

  it("still completes stale-price cleanup and saves lastScrapedUpdate if price history recording fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const repos = makeRepos({ previousCount: 2 });
    repos.marketProduct.findPricesByMarket = vi.fn().mockResolvedValue(new Map());
    const priceHistory = {
      recordDeltas: vi.fn().mockRejectedValue(new Error("write error")),
    };

    const sut = new ScraperService(
      repos.chain,
      repos.market,
      repos.product,
      repos.marketProduct,
      repos.image,
      repos.geocoder,
      repos.orphans,
      priceHistory,
    );

    const newUpdateDate = new Date("2026-03-01T00:00:00Z");
    await sut.runForMarket(
      makeScraper({
        upToDate: false,
        products: [{ title: "P0", price: 10, category: "Општо" }],
        newUpdateDate,
      }),
    );

    expect(repos.marketProduct.deleteUnseenSince).toHaveBeenCalledTimes(1);
    expect(repos.market.save).toHaveBeenCalledTimes(1);
  });
});
