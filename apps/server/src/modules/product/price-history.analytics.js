const SIGNIFICANT_CHANGE_PCT = 5;
const PRE_DISCOUNT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

const round1 = (n) => Math.round(n * 10) / 10;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : round1((sorted[mid - 1] + sorted[mid]) / 2);
};

/**
 * Summarizes a chronological series of price-history entries for one product
 * (optionally filtered to one market) and classifies recent price moves into
 * real discounts, fake discounts (raised shortly before a drop), or increases.
 *
 * @param {Array<{ price: number, previousPrice?: number | null, recordedAt: Date | string }>} entries
 */
export const summarizePriceHistory = (entries) => {
  if (!entries.length) {
    return {
      count: 0,
      currentPrice: null,
      minPrice: null,
      maxPrice: null,
      medianPrice: null,
      previousPrice: null,
      lastChange: 0,
      lastChangePercent: null,
      discountStatus: "stable",
    };
  }

  const prices = entries.map((e) => e.price);
  const latest = entries[entries.length - 1];
  const currentPrice = latest.price;
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const medianPrice = median(prices);

  const previousPrice =
    latest.previousPrice ??
    (entries.length >= 2 ? entries[entries.length - 2].price : null);
  const lastChange =
    previousPrice != null ? round1(currentPrice - previousPrice) : 0;
  const lastChangePercent =
    previousPrice != null && previousPrice > 0
      ? round1(((currentPrice - previousPrice) / previousPrice) * 100)
      : null;

  let discountStatus = "stable";
  if (lastChangePercent !== null && lastChangePercent <= -SIGNIFICANT_CHANGE_PCT) {
    // Check whether the previous price was itself an artificial markup within 14 days
    // above an earlier lower baseline (classic pre-discount inflation).
    const latestTime = new Date(latest.recordedAt).getTime();
    const prior = entries.length >= 2 ? entries[entries.length - 2] : null;
    const priorBaseline = entries.length >= 3 ? entries[entries.length - 3] : null;
    const priorRaisedRecently =
      prior &&
      priorBaseline &&
      latestTime - new Date(prior.recordedAt).getTime() <= PRE_DISCOUNT_WINDOW_MS &&
      prior.price > priorBaseline.price &&
      currentPrice >= priorBaseline.price * 0.98;

    discountStatus = priorRaisedRecently ? "fake-discount" : "real-discount";
  } else if (lastChangePercent !== null && lastChangePercent >= SIGNIFICANT_CHANGE_PCT) {
    discountStatus = "price-increase";
  }

  return {
    count: entries.length,
    currentPrice,
    minPrice,
    maxPrice,
    medianPrice,
    previousPrice,
    lastChange,
    lastChangePercent,
    discountStatus,
  };
};
