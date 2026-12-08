import { z } from "zod";
import { messages } from "../../shared/schemas/messages.js";

export const updateFeatureFlagSchema = z.object({
  key: z
    .string()
    .min(1, "Key is required.")
    .max(64, "Key is too long.")
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Key may contain only lowercase letters, numbers, and hyphens."),
  enabled: z.boolean(messages("Enabled is required.")),
  description: z.string().max(500).optional(),
});
