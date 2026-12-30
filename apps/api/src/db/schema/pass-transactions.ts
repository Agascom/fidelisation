import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  PASS_TRANSACTION_TYPES,
  type PassTransactionType,
} from "@fideli/shared";
import { salons } from "./salons";
import { clients } from "./clients";
import { users } from "./users";
import { visits } from "./visits";
import { clientPasses } from "./passes";

export const passTransactionTypeEnum = pgEnum("pass_transaction_type", PASS_TRANSACTION_TYPES);

/** Journal des mouvements d'un forfait client (achat, consommation, geste, prolongation, annulation). */
export const passTransactions = pgTable(
  "pass_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "restrict" }),
    passId: uuid("pass_id")
      .notNull()
      .references(() => clientPasses.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    visitId: uuid("visit_id").references(() => visits.id, { onDelete: "set null" }),
    type: passTransactionTypeEnum("type").$type<PassTransactionType>().notNull(),
    sessionsDelta: integer("sessions_delta").notNull().default(0),
    remainingAfter: integer("remaining_after").notNull(),
    reason: text("reason"),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("pass_transactions_pass_created_idx").on(table.passId, table.createdAt),
    index("pass_transactions_salon_client_idx").on(table.salonId, table.clientId),
  ]
);
