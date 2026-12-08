import { z } from "zod";
import { messages } from "../../shared/schemas/messages.js";
import { zodObjectId } from "../../shared/schemas/zodObjectId.js";
import { paginationWithAllSchema } from "../../shared/schemas/paginationSchema.js";

export const marketQuerySchema = paginationWithAllSchema.extend({
  name: z.string().max(200).optional(),
  chainId: zodObjectId.optional(),
});

const coordinatesSchema = z.tuple(
  [
    z
      .number(messages("Coordinate is required.", "Coordinate must be a number."))
      .min(-90, "Latitude must be between -90 and 90.")
      .max(90, "Latitude must be between -90 and 90."),
    z
      .number(messages("Coordinate is required.", "Coordinate must be a number."))
      .min(-180, "Longitude must be between -180 and 180.")
      .max(180, "Longitude must be between -180 and 180."),
  ],
  messages("Location coordinates are required."),
);

export const createMarketSchema = z.object({
  name: z
    .string(messages("Market name is required."))
    .min(1, "Market name cannot be empty.")
    .max(200, "Market name is too long."),
  location: coordinatesSchema,
  chain: zodObjectId,
});

export const updateMarketSchema = z.object({
  id: zodObjectId,
  name: z.string().min(1).max(200).optional(),
  location: coordinatesSchema.optional(),
  chain: zodObjectId.optional(),
});
