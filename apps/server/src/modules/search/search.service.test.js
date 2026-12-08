import { describe, it, expect, vi, beforeEach } from "vitest";
import { SearchService } from "./search.service.js";

const emptyRepository = () => ({
  findMatching: vi.fn().mockResolvedValue([]),
  findTitleStartingWith: vi.fn().mockResolvedValue([]),
  findMatchingInMarket: vi.fn().mockResolvedValue([]),
  findMarketProductIds: vi.fn().mockResolvedValue([]),
  keepPriced: vi.fn(async (ids) => ids.map(String)),
  findPriceRanges: vi.fn().mockResolvedValue(new Map()),
  findTitles: vi.fn().mockResolvedValue(new Map()),
  findForDisplay: vi.fn().mockResolvedValue({ products: [], marketProducts: [] }),
});

describe("SearchService", () => {
  let embeddingService;
  let vectorIndex;
  let featureFlagService;
  let service;

  beforeEach(() => {
    embeddingService = {
      isAvailable: vi.fn().mockReturnValue(true),
      generateEmbedding: vi.fn(),
    };
    vectorIndex = {
      isReady: vi.fn().mockReturnValue(true),
      load: vi.fn().mockResolvedValue(undefined),
      search: vi.fn().mockReturnValue([]),
    };
    featureFlagService = { isEnabled: vi.fn() };
    service = new SearchService(emptyRepository(), embeddingService, vectorIndex, featureFlagService);
  });

  it("returns empty results when ai-search flag is disabled", async () => {
    featureFlagService.isEnabled.mockResolvedValue(false);

    const result = await service.search({ q: "test", page: 1, limit: 10 });
    expect(result.data).toEqual([]);
    expect(result.pagination.total).toBe(0);
    expect(embeddingService.generateEmbedding).not.toHaveBeenCalled();
  });

  it("embeds the query for vector search", async () => {
    featureFlagService.isEnabled.mockResolvedValue(true);
    embeddingService.generateEmbedding.mockResolvedValue(new Array(768).fill(0));

    await service.search({ q: "леб", page: 1, limit: 10 });

    expect(embeddingService.generateEmbedding).toHaveBeenCalledWith("леб");
  });

  it("embeds Latin queries in Cyrillic", async () => {
    featureFlagService.isEnabled.mockResolvedValue(true);
    embeddingService.generateEmbedding.mockResolvedValue([1, 0]);

    await service.search({ q: "najeftin kaskaval", page: 1, limit: 10 });

    expect(embeddingService.generateEmbedding).toHaveBeenCalledWith("каскавал");
  });

  it("starts loading the index and answers keyword-only while it isn't ready", async () => {
    featureFlagService.isEnabled.mockResolvedValue(true);
    vectorIndex.isReady.mockReturnValue(false);

    await service.search({ q: "леб", page: 1, limit: 10 });

    expect(vectorIndex.load).toHaveBeenCalled();
    expect(embeddingService.generateEmbedding).not.toHaveBeenCalled();
  });

  it("answers keyword-only when the query embedding fails", async () => {
    featureFlagService.isEnabled.mockResolvedValue(true);
    embeddingService.generateEmbedding.mockRejectedValue(new Error("503 UNAVAILABLE"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await service.search({ q: "леб", page: 1, limit: 10 });

    expect(result.data).toEqual([]);
    expect(vectorIndex.search).not.toHaveBeenCalled();
  });

  it("falls back to keyword-only when embeddings unavailable", async () => {
    featureFlagService.isEnabled.mockResolvedValue(true);
    embeddingService.isAvailable.mockReturnValue(false);

    const result = await service.search({ q: "test", page: 1, limit: 10 });
    expect(result.data).toEqual([]);
    expect(embeddingService.generateEmbedding).not.toHaveBeenCalled();
  });

  it("degrades to keyword-only when vectorIndex.search rejects", async () => {
    featureFlagService.isEnabled.mockResolvedValue(true);
    embeddingService.generateEmbedding.mockResolvedValue([1, 0]);
    vectorIndex.search.mockRejectedValue(new Error("Vector worker exited"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await service.search({ q: "леб", page: 1, limit: 10 });
    expect(result.data).toEqual([]);
    expect(vectorIndex.search).toHaveBeenCalledTimes(1);

    const ingredient = await service.findIngredientCandidates("леб");
    expect(ingredient).toBeNull();
  });
});
