import { z } from "zod";

export const googleLoginSchema = z
  .object({
    idToken: z.string().trim().min(1, "Google idToken is required"),
    platform: z.enum(["web", "android", "ios"]),
  })
  .strict();

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().trim().min(1, "refreshToken is required"),
  })
  .strict();

export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
