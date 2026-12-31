import { z } from "zod";
import { uuidSchema } from "./common.schema";

export const APPOINTMENT_STATUS_VALUES = ["BOOKED", "CONFIRMED", "CANCELLED", "DONE", "NO_SHOW"] as const;

export const createAppointmentSchema = z
  .object({
    clientId: uuidSchema,
    serviceId: uuidSchema.optional(),
    assignedMembershipId: uuidSchema.optional(),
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
    assignedMembershipId: uuidSchema.optional(),
    status: z.enum(APPOINTMENT_STATUS_VALUES).optional(),
    /** Filtrer sur une journée ciblée au format YYYY-MM-DD (fuseau Africa/Libreville). */
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La date doit être au format YYYY-MM-DD.")
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const updateAppointmentStatusSchema = z
  .object({
    status: z.enum(APPOINTMENT_STATUS_VALUES),
  })
  .strict();

export const availableSlotsQuerySchema = z
  .object({
    date: z
      .string({ error: "La date est requise." })
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La date doit être au format YYYY-MM-DD."),
    assignedMembershipId: uuidSchema.optional(),
    serviceId: uuidSchema.optional(),
    /** Durée d'un créneau en minutes (par défaut 30). */
    slotMinutes: z.coerce.number().int().min(15).max(240).default(30),
    /** Heure d'ouverture (format HH:MM, par défaut 08:00). */
    openTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Heure d'ouverture invalide (HH:MM).")
      .default("08:00"),
    /** Heure de fermeture (format HH:MM, par défaut 19:00). */
    closeTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Heure de fermeture invalide (HH:MM).")
      .default("19:00"),
  })
  .strict();

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;
export type AvailableSlotsQuery = z.infer<typeof availableSlotsQuerySchema>;
