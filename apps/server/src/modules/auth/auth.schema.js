import { z } from "zod";
import { messages } from "../../shared/schemas/messages.js";

export const loginSchema = z.object({
  username: z
    .string(messages("Username is required."))
    .min(1, "Username is required.")
    .max(128, "Username is too long."),
  password: z
    .string(messages("Password is required."))
    .min(1, "Password is required.")
    .max(256, "Password is too long."),
});
