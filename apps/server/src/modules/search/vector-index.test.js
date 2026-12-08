import { describe, it, expect, vi, afterEach } from "vitest";
import { VectorIndex } from "./vector-index.js";
import { encodeEmbedding } from "./embedding-codec.js";

const rows = [
  { product: "milk", embedding: [1, 0, 0] },
  { product: "cheese", embedding: encodeEmbedding([0.8, 0.6, 0]) },
  { product: "soap", embedding: [0, 0, 1] },
];

const makeRepo = (data = rows, version = "v1") => ({
  count: vi.fn(async () => data.length),
  latestVersion: vi.fn(async () => version),
  streamAll: () => data,
});

const quiet = { logger: { log: () => {}, error: () => {} } };
/** @type {VectorIndex[]} */
const openIndices = [];

const makeIndex = (repo = makeRepo(), opts = {}) => {
  const index = new VectorIndex(repo, { ...quiet, ...opts });
  openIndices.push(index);
  return index;
};

afterEach(async () => {
  await Promise.all(openIndices.splice(0).map((idx) => idx.close()));
});

describe("VectorIndex", () => {
  it("ranks by cosine similarity, reading packed and legacy embeddings", async () => {
    const index = makeIndex(makeRepo(), { workerCount: 0 });
    await index.load();

    const hits = await index.search([2, 0.1, 0], { k: 3 });

    expect(hits.map((h) => h.productId)).toEqual(["milk", "cheese", "soap"]);
    expect(hits[0].score).toBeCloseTo(0.9988, 2);
    expect(hits[1].score).toBeCloseTo(0.829, 2);
  });

  it("keeps only the best k", async () => {
    const index = makeIndex(makeRepo(), { workerCount: 0 });
    await index.load();

    const hits = await index.search([0, 0, 1], { k: 1 });
    expect(hits.map((h) => h.productId)).toEqual(["soap"]);
  });

  it("limits the search to the given products", async () => {
    const index = makeIndex(makeRepo(), { workerCount: 0 });
    await index.load();

    const hits = await index.search([1, 0, 0], { k: 5, productIds: ["soap", "cheese", "unknown"] });

    expect(hits.map((h) => h.productId)).toEqual(["cheese", "soap"]);
  });

  it("returns nothing before loading or for a wrong-sized query", async () => {
    const index = makeIndex(makeRepo(), { workerCount: 0 });
    expect(await index.search([1, 0, 0])).toEqual([]);
    await index.load();
    expect(await index.search([1, 0])).toEqual([]);
  });

  it("scans SharedArrayBuffer vectors off the main thread in worker_threads", async () => {
    const index = makeIndex(makeRepo(), { workerCount: 2, inlineThreshold: 0 });
    await index.load();

    const [a, b, subset] = await Promise.all([
      index.search([2, 0.1, 0], { k: 3 }),
      index.search([0, 0, 1], { k: 1 }),
      index.search([1, 0, 0], { k: 5, productIds: ["soap", "cheese"] }),
    ]);

    expect(a.map((h) => h.productId)).toEqual(["milk", "cheese", "soap"]);
    expect(a[0].score).toBeCloseTo(0.9988, 2);
    expect(b.map((h) => h.productId)).toEqual(["soap"]);
    expect(subset.map((h) => h.productId)).toEqual(["cheese", "soap"]);
    expect(index.pool.length).toBeGreaterThan(0);
  });

  it("syncs workers to the new SharedArrayBuffer after a reload", async () => {
    let data = rows;
    let version = "v1";
    const repo = {
      count: vi.fn(async () => data.length),
      latestVersion: vi.fn(async () => version),
      streamAll: () => data,
    };
    const index = makeIndex(repo, { workerCount: 1, inlineThreshold: 0 });
    await index.load();
    expect((await index.search([0, 1, 0], { k: 1 }))[0].productId).toBe("cheese");

    data = [...rows, { product: "butter", embedding: [0, 1, 0] }];
    version = "v2";
    await index.refreshIfStale();

    expect((await index.search([0, 1, 0], { k: 1 }))[0].productId).toBe("butter");
  });

  it("reloads only when the stored version changes", async () => {
    const repo = makeRepo();
    const index = makeIndex(repo, { workerCount: 0 });
    await index.load();
    const load = vi.spyOn(index, "load");

    await index.refreshIfStale();
    expect(load).not.toHaveBeenCalled();

    repo.latestVersion.mockResolvedValue("v2");
    await index.refreshIfStale();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("deduplicates repeated productIds in scoped searches", async () => {
    const index = makeIndex(makeRepo(), { workerCount: 0 });
    await index.load();

    const hits = await index.search([1, 0, 0], {
      k: 5,
      productIds: ["milk", "milk", "cheese"],
    });

    expect(hits.map((h) => h.productId)).toEqual(["milk", "cheese"]);
  });
});
