import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const createAppointmentSchema = z
  .object({
    clientId: uuidSchema,
    serviceId: uuidSchema.optional(),
    startsAt: z
      .string({ error: "La date de début est requise." })
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .refine((date) => !Number.isNaN(date.getTime()), { error: "Date de début invalide." }),
    endsAt: z
      .string()
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .refine((date) => !Number.isNaN(date.getTime()), { error: "Date de fin invalide." })
      .optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const appointmentListQuerySchema = z
  .object({
    clientId: uuidSchema.optional(),
    status: z.enum(["BOOKED", "CONFIRMED", "CANCELLED", "DONE", "NO_SHOW"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const updateAppointmentStatusSchema = z
  .object({
    status: z.enum(["BOOKED", "CONFIRMED", "CANCELLED", "DONE", "NO_SHOW"]),
  })
  .strict();

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;
