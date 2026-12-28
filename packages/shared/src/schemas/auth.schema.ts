import { z } from "zod";

export const passwordSchema = z
  .string({ error: "Le mot de passe est requis." })
  .min(10, { error: "Le mot de passe doit contenir au moins 10 caractères." })
  .max(128, { error: "Le mot de passe est trop long (128 caractères max)." });

export const loginSchema = z
  .object({
    identifier: z.string({ error: "Email ou téléphone requis." }).trim().min(3).max(254),
    password: z.string({ error: "Le mot de passe est requis." }).min(1).max(128),
  })
  .strict();

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string({ error: "Le jeton de rafraîchissement est requis." }).min(32).max(512),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: "Le mot de passe actuel est requis." }).min(1).max(128),
    newPassword: passwordSchema,
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
