import mongoose from "mongoose";

const PriceHistorySchema = new mongoose.Schema({
  market: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Market",
    required: true,
  },
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: true,
  },
  price: {
    type: Number,
    required: true,
  },
  previousPrice: {
    type: Number,
    default: null,
  },
  change: {
    type: Number,
    default: 0,
  },
  changePercent: {
    type: Number,
    default: null,
  },
  recordedAt: {
    type: Date,
    default: Date.now,
    required: true,
  },
});

PriceHistorySchema.index({ product: 1, market: 1, recordedAt: -1 });
PriceHistorySchema.index({ recordedAt: -1 });

export const PriceHistoryModel = mongoose.model(
  "PriceHistory",
  PriceHistorySchema,
  "price_history",
);
