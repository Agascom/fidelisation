CREATE TYPE "public"."pass_status" AS ENUM('ACTIVE', 'EXHAUSTED', 'EXPIRED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."pass_transaction_type" AS ENUM('PURCHASE', 'CONSUME', 'GIFT', 'EXTEND', 'CANCEL', 'REFUND');--> statement-breakpoint
CREATE TABLE "client_passes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"plan_name" text NOT NULL,
	"session_label" text NOT NULL,
	"service_id" uuid,
	"total_sessions" integer NOT NULL,
	"remaining_sessions" integer NOT NULL,
	"price_xaf" integer DEFAULT 0 NOT NULL,
	"purchased_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" "pass_status" DEFAULT 'ACTIVE' NOT NULL,
	"notes" text,
	"created_by_membership_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pass_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"session_label" text DEFAULT 'séance' NOT NULL,
	"session_count" integer NOT NULL,
	"validity_days" integer NOT NULL,
	"price_xaf" integer DEFAULT 0 NOT NULL,
	"service_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pass_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"pass_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"visit_id" uuid,
	"type" "pass_transaction_type" NOT NULL,
	"sessions_delta" integer DEFAULT 0 NOT NULL,
	"remaining_after" integer NOT NULL,
	"reason" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ia_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"appointment_id" uuid,
	"messages_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'en_cours' NOT NULL,
	"confirmation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "salons" ALTER COLUMN "settings_json" SET DEFAULT '{"minVisitIntervalMinutes":120,"dailyMessageCap":30,"minSendDelaySeconds":25,"maxSendDelaySeconds":90,"referralWelcomeEnabled":true,"referralWelcomeBenefitType":"PERCENT","referralWelcomeBenefitValue":10,"relanceIntervalleJours":14,"relanceActif":true,"iaConfirmationActif":false}'::jsonb;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "pass_id" uuid;--> statement-breakpoint
ALTER TABLE "client_passes" ADD CONSTRAINT "client_passes_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_passes" ADD CONSTRAINT "client_passes_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_passes" ADD CONSTRAINT "client_passes_plan_id_pass_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."pass_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_passes" ADD CONSTRAINT "client_passes_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_passes" ADD CONSTRAINT "client_passes_created_by_membership_id_memberships_id_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_plans" ADD CONSTRAINT "pass_plans_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_plans" ADD CONSTRAINT "pass_plans_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_transactions" ADD CONSTRAINT "pass_transactions_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_transactions" ADD CONSTRAINT "pass_transactions_pass_id_client_passes_id_fk" FOREIGN KEY ("pass_id") REFERENCES "public"."client_passes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_transactions" ADD CONSTRAINT "pass_transactions_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_transactions" ADD CONSTRAINT "pass_transactions_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pass_transactions" ADD CONSTRAINT "pass_transactions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_conversations" ADD CONSTRAINT "ia_conversations_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_conversations" ADD CONSTRAINT "ia_conversations_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ia_conversations" ADD CONSTRAINT "ia_conversations_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_passes_salon_client_idx" ON "client_passes" USING btree ("salon_id","client_id");--> statement-breakpoint
CREATE INDEX "client_passes_salon_status_expires_idx" ON "client_passes" USING btree ("salon_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "pass_plans_salon_active_idx" ON "pass_plans" USING btree ("salon_id","is_active");--> statement-breakpoint
CREATE INDEX "pass_transactions_pass_created_idx" ON "pass_transactions" USING btree ("pass_id","created_at");--> statement-breakpoint
CREATE INDEX "pass_transactions_salon_client_idx" ON "pass_transactions" USING btree ("salon_id","client_id");--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_pass_id_client_passes_id_fk" FOREIGN KEY ("pass_id") REFERENCES "public"."client_passes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visits_pass_idx" ON "visits" USING btree ("pass_id");