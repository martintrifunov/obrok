import { z } from "zod";
import { messages } from "../../shared/schemas/messages.js";
import { zodObjectId } from "../../shared/schemas/zodObjectId.js";
import { paginationWithAllSchema } from "../../shared/schemas/paginationSchema.js";

export const chainQuerySchema = paginationWithAllSchema.extend({
  name: z.string().max(200).optional(),
});

export const createChainSchema = z.object({
  name: z
    .string(messages("Chain name is required."))
    .min(1, "Chain name cannot be empty.")
    .max(200, "Chain name is too long."),
  image: zodObjectId,
});

export const updateChainSchema = z.object({
  id: zodObjectId,
  name: z.string().min(1).max(200).optional(),
  image: zodObjectId.optional(),
});
