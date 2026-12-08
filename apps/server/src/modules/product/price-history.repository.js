import { PriceHistoryModel } from "./price-history.model.js";

const round1 = (n) => Math.round(n * 10) / 10;

const MAX_HISTORY_ENTRIES = 500;

export class PriceHistoryRepository {
  /**
   * Inserts delta-only price observations (entries whose price changed or
   * appeared for the first time). Unchanged prices are never stored.
   *
   * @param {Array<{ market: unknown, product: unknown, price: number, previousPrice?: number | null }>} entries
   * @param {{ recordedAt?: Date }} [options]
   */
  async recordDeltas(entries, { recordedAt = new Date() } = {}) {
    const docs = [];
    for (const { market, product, price, previousPrice = null } of entries) {
      if (!Number.isFinite(price) || price <= 0) continue;
      if (previousPrice !== null && previousPrice === price) continue;
      const change = previousPrice !== null ? round1(price - previousPrice) : 0;
      const changePercent =
        previousPrice !== null && previousPrice > 0
          ? round1(((price - previousPrice) / previousPrice) * 100)
          : null;
      docs.push({
        market,
        product,
        price,
        previousPrice,
        change,
        changePercent,
        recordedAt,
      });
    }

    if (!docs.length) return { insertedCount: 0 };
    await PriceHistoryModel.insertMany(docs, { ordered: false });
    return { insertedCount: docs.length };
  }

  /**
   * @param {string} productId
   * @param {{ marketId?: string, days?: number }} [options]
   */
  async findByProduct(productId, { marketId, days = 90 } = {}) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    /** @type {Record<string, any>} */
    const query = {
      product: productId,
      recordedAt: { $gte: since },
    };
    if (marketId) query.market = marketId;

    const docs = await PriceHistoryModel.find(query)
      .sort({ recordedAt: -1 })
      .limit(MAX_HISTORY_ENTRIES)
      .select("market price previousPrice change changePercent recordedAt")
      .populate({
        path: "market",
        select: "name chain",
        populate: { path: "chain", select: "name" },
      })
      .lean()
      .exec();
    return docs.reverse();
  }

  async deleteByProduct(productId) {
    return PriceHistoryModel.deleteMany({ product: productId }).exec();
  }

  async deleteByProducts(productIds) {
    if (!productIds.length) return { deletedCount: 0 };
    return PriceHistoryModel.deleteMany({ product: { $in: productIds } }).exec();
  }

  async deleteByMarket(marketId) {
    return PriceHistoryModel.deleteMany({ market: marketId }).exec();
  }
}
