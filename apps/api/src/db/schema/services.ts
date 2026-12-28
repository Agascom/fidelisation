import { boolean, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { salons } from "./salons";

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  salonId: uuid("salon_id")
    .notNull()
    .references(() => salons.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  priceXaf: integer("price_xaf").notNull(),
  durationMinutes: integer("duration_minutes"),
  isHaircut: boolean("is_haircut").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
