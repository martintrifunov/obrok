import { z } from "zod";
import { messages } from "../../shared/schemas/messages.js";
import { zodObjectId } from "../../shared/schemas/zodObjectId.js";
import { paginationSchema } from "../../shared/schemas/paginationSchema.js";

export const productQuerySchema = paginationSchema.extend({
  title: z.string().max(200).optional(),
  category: z.string().max(200).optional(),
  marketId: zodObjectId.optional(),
  minPrice: z.coerce.number().positive().optional(),
  maxPrice: z.coerce.number().positive().optional(),
});

export const createProductSchema = z
  .object({
    title: z
      .string(messages("Product title is required."))
      .min(1, "Product title cannot be empty.")
      .max(500, "Product title is too long."),
    description: z
      .string()
      .min(1, "Description cannot be empty.")
      .max(20000, "Description is too long.")
      .optional(),
    category: z
      .string()
      .min(1, "Category cannot be empty.")
      .max(200, "Category is too long.")
      .optional(),
    image: zodObjectId.optional(),
    market: zodObjectId.optional(),
    price: z.number().positive("Price must be greater than 0.").optional(),
  })
  .refine(
    (data) => !!data.market === !!data.price,
    {
      message: "Market and price must be provided together.",
      path: ["market"],
    },
  );

export const updateProductSchema = z.object({
  id: zodObjectId,
  title: z.string().min(1).max(500).optional(),
  description: z.string().min(1).max(20000).optional(),
  category: z.string().min(1).max(200).optional(),
  // null clears the image; omitted leaves it unchanged.
  image: zodObjectId.nullable().optional(),
  // Only hand-added prices (not scraped ones) can be changed or removed.
  prices: z
    .array(
      z.object({
        market: zodObjectId,
        price: z.number().positive("Price must be greater than 0."),
      }),
    )
    .max(500)
    .optional(),
  removedMarkets: z.array(zodObjectId).max(500).optional(),
  // New hand-added prices at markets the product isn't sold at yet.
  addedPrices: z
    .array(
      z.object({
        market: zodObjectId,
        price: z.number().positive("Price must be greater than 0."),
      }),
    )
    .max(500)
    .refine(
      (entries) => new Set(entries.map((e) => e.market)).size === entries.length,
      "Each market can only be added once.",
    )
    .optional(),
});

export const categoriesQuerySchema = z.object({
  marketId: zodObjectId.optional(),
});

export const priceHistoryQuerySchema = z.object({
  marketId: zodObjectId.optional(),
  days: z.coerce.number().int().min(7).max(365).default(90),
});
