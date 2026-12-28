CREATE TYPE "public"."salon_status" AS ENUM('ACTIVE', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('ACTIVE', 'SUSPENDED', 'DELETED');--> statement-breakpoint
CREATE TYPE "public"."membership_role" AS ENUM('MANAGER', 'EMPLOYEE');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('ACTIVE', 'SUSPENDED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."client_status" AS ENUM('ACTIVE', 'ARCHIVED', 'ANONYMIZED');--> statement-breakpoint
CREATE TYPE "public"."loyalty_program_type" AS ENUM('STAMPS', 'POINTS');--> statement-breakpoint
CREATE TYPE "public"."appointment_status" AS ENUM('BOOKED', 'CONFIRMED', 'CANCELLED', 'DONE', 'NO_SHOW');--> statement-breakpoint
CREATE TYPE "public"."visit_status" AS ENUM('VALIDATED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."benefit_type" AS ENUM('PERCENT', 'AMOUNT', 'FREE_SERVICE');--> statement-breakpoint
CREATE TYPE "public"."referral_status" AS ENUM('PENDING', 'QUALIFIED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."reward_source_type" AS ENUM('LOYALTY', 'REFERRAL_TIER', 'REFERRAL_WELCOME');--> statement-breakpoint
CREATE TYPE "public"."reward_status" AS ENUM('AVAILABLE', 'USED', 'EXPIRED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."wa_provider" AS ENUM('BAILEYS');--> statement-breakpoint
CREATE TYPE "public"."wa_session_status" AS ENUM('DISCONNECTED', 'QR_PENDING', 'PAIRING_PENDING', 'CONNECTING', 'CONNECTED', 'ERROR', 'BANNED_OR_RESTRICTED');--> statement-breakpoint
CREATE TYPE "public"."campaign_status" AS ENUM('DRAFT', 'PREVIEW', 'RUNNING', 'PAUSED', 'DONE', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."channel" AS ENUM('WHATSAPP');--> statement-breakpoint
CREATE TYPE "public"."message_category" AS ENUM('SERVICE', 'MARKETING');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED', 'SKIPPED_OPT_OUT');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "salons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"phone_e164" text,
	"address" text,
	"timezone" text DEFAULT 'Africa/Libreville' NOT NULL,
	"status" "salon_status" DEFAULT 'ACTIVE' NOT NULL,
	"settings_json" jsonb DEFAULT '{"minVisitIntervalMinutes":120,"dailyMessageCap":30,"minSendDelaySeconds":25,"maxSendDelaySeconds":90,"referralWelcomeEnabled":true,"referralWelcomeBenefitType":"PERCENT","referralWelcomeBenefitValue":10}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salons_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "auth_refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"replaced_by_token_id" uuid,
	"device_label" text,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"phone_e164" text,
	"password_hash" text NOT NULL,
	"full_name" text NOT NULL,
	"is_super_admin" boolean DEFAULT false NOT NULL,
	"status" "user_status" DEFAULT 'ACTIVE' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "membership_role" DEFAULT 'EMPLOYEE' NOT NULL,
	"status" "membership_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_number" integer NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text,
	"phone_e164" text NOT NULL,
	"referral_code" text NOT NULL,
	"referred_by_client_id" uuid,
	"status" "client_status" DEFAULT 'ACTIVE' NOT NULL,
	"anonymized_at" timestamp with time zone,
	"last_visit_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loyalty_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"current_stamps" integer DEFAULT 0 NOT NULL,
	"current_points" integer DEFAULT 0 NOT NULL,
	"public_token_hash" text NOT NULL,
	"token_rotated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loyalty_programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "loyalty_program_type" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"stamps_target" integer,
	"points_per_visit" integer DEFAULT 0 NOT NULL,
	"points_per_xaf_threshold" integer,
	"reward_points_threshold" integer,
	"reward_label" text NOT NULL,
	"min_visit_interval_minutes" integer DEFAULT 120 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price_xaf" integer NOT NULL,
	"duration_minutes" integer,
	"is_haircut" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"service_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"status" "appointment_status" DEFAULT 'BOOKED' NOT NULL,
	"notes" text,
	"created_by_membership_id" uuid,
	"reminder_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"program_id" uuid,
	"service_id" uuid,
	"appointment_id" uuid,
	"performed_by_membership_id" uuid,
	"visited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"amount_xaf" integer,
	"is_paid" boolean DEFAULT true NOT NULL,
	"status" "visit_status" DEFAULT 'VALIDATED' NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"cancelled_by_membership_id" uuid,
	"idempotency_key" text NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referral_tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"validated_referrals_required" integer NOT NULL,
	"benefit_type" "benefit_type" NOT NULL,
	"benefit_value" integer NOT NULL,
	"service_scope" text DEFAULT 'HAIRCUTS' NOT NULL,
	"service_ids_json" jsonb,
	"max_uses_per_reward" integer DEFAULT 1 NOT NULL,
	"validity_days" integer DEFAULT 30 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_tiers_threshold_positive" CHECK ("referral_tiers"."validated_referrals_required" > 0),
	CONSTRAINT "referral_tiers_benefit_positive" CHECK ("referral_tiers"."benefit_value" > 0)
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"referrer_client_id" uuid NOT NULL,
	"referred_client_id" uuid NOT NULL,
	"status" "referral_status" DEFAULT 'PENDING' NOT NULL,
	"qualified_visit_id" uuid,
	"qualified_at" timestamp with time zone,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referrals_no_self_referral" CHECK ("referrals"."referrer_client_id" <> "referrals"."referred_client_id")
);
--> statement-breakpoint
CREATE TABLE "redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"reward_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"visit_id" uuid,
	"redeemed_by_membership_id" uuid,
	"redeemed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"amount_before_xaf" integer NOT NULL,
	"discount_xaf" integer NOT NULL,
	"amount_after_xaf" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "redemptions_discount_non_negative" CHECK ("redemptions"."discount_xaf" >= 0),
	CONSTRAINT "redemptions_amount_after_non_negative" CHECK ("redemptions"."amount_after_xaf" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"source_type" "reward_source_type" NOT NULL,
	"source_id" text,
	"label" text NOT NULL,
	"benefit_type" "benefit_type" NOT NULL,
	"benefit_value" integer NOT NULL,
	"service_scope" text DEFAULT 'ALL' NOT NULL,
	"service_ids_json" jsonb,
	"status" "reward_status" DEFAULT 'AVAILABLE' NOT NULL,
	"remaining_uses" integer DEFAULT 1 NOT NULL,
	"expires_at" timestamp with time zone,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rewards_benefit_value_positive" CHECK ("rewards"."benefit_value" > 0),
	CONSTRAINT "rewards_remaining_uses_non_negative" CHECK ("rewards"."remaining_uses" >= 0)
);
--> statement-breakpoint
CREATE TABLE "wa_auth_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"key_type" text NOT NULL,
	"key_id" text NOT NULL,
	"payload_encrypted" text NOT NULL,
	"payload_nonce" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wa_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"provider" "wa_provider" DEFAULT 'BAILEYS' NOT NULL,
	"phone_e164" text,
	"status" "wa_session_status" DEFAULT 'DISCONNECTED' NOT NULL,
	"last_qr" text,
	"last_qr_at" timestamp with time zone,
	"pairing_code" text,
	"last_connected_at" timestamp with time zone,
	"last_disconnected_at" timestamp with time zone,
	"reconnect_attempts" integer DEFAULT 0 NOT NULL,
	"daily_sent_count" integer DEFAULT 0 NOT NULL,
	"daily_sent_date" text,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"worker_instance_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"template_id" uuid,
	"name" text NOT NULL,
	"body_fr" text NOT NULL,
	"type" "message_category" DEFAULT 'MARKETING' NOT NULL,
	"audience_filter_json" jsonb,
	"status" "campaign_status" DEFAULT 'DRAFT' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"created_by_membership_id" uuid,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"channel" "channel" DEFAULT 'WHATSAPP' NOT NULL,
	"service_opt_in" boolean DEFAULT true NOT NULL,
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"service_opt_in_at" timestamp with time zone DEFAULT now(),
	"marketing_opt_in_at" timestamp with time zone,
	"opted_out_at" timestamp with time zone,
	"source" text DEFAULT 'STAFF' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" "message_category" NOT NULL,
	"channel" "channel" DEFAULT 'WHATSAPP' NOT NULL,
	"body_fr" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"campaign_id" uuid,
	"client_id" uuid,
	"to_phone_e164" text NOT NULL,
	"channel" "channel" DEFAULT 'WHATSAPP' NOT NULL,
	"category" "message_category" NOT NULL,
	"template_code" text,
	"body_text" text NOT NULL,
	"metadata_json" jsonb,
	"status" "outbox_status" DEFAULT 'PENDING' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider_message_id" text,
	"dedupe_key" text,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"locked_by_worker_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"plan_code" text DEFAULT 'TRIAL' NOT NULL,
	"status" "subscription_status" DEFAULT 'TRIAL' NOT NULL,
	"period_start" timestamp with time zone DEFAULT now() NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"amount_xaf" integer DEFAULT 0 NOT NULL,
	"payment_method_manual" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"severity" text DEFAULT 'INFO' NOT NULL,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_referred_by_client_id_clients_id_fk" FOREIGN KEY ("referred_by_client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_cards" ADD CONSTRAINT "loyalty_cards_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_cards" ADD CONSTRAINT "loyalty_cards_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_cards" ADD CONSTRAINT "loyalty_cards_program_id_loyalty_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."loyalty_programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_programs" ADD CONSTRAINT "loyalty_programs_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_created_by_membership_id_memberships_id_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_program_id_loyalty_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."loyalty_programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_performed_by_membership_id_memberships_id_fk" FOREIGN KEY ("performed_by_membership_id") REFERENCES "public"."memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_cancelled_by_membership_id_memberships_id_fk" FOREIGN KEY ("cancelled_by_membership_id") REFERENCES "public"."memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_tiers" ADD CONSTRAINT "referral_tiers_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_client_id_clients_id_fk" FOREIGN KEY ("referrer_client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referred_client_id_clients_id_fk" FOREIGN KEY ("referred_client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_qualified_visit_id_visits_id_fk" FOREIGN KEY ("qualified_visit_id") REFERENCES "public"."visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_reward_id_rewards_id_fk" FOREIGN KEY ("reward_id") REFERENCES "public"."rewards"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_redeemed_by_membership_id_memberships_id_fk" FOREIGN KEY ("redeemed_by_membership_id") REFERENCES "public"."memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_auth_keys" ADD CONSTRAINT "wa_auth_keys_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_sessions" ADD CONSTRAINT "wa_sessions_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_template_id_message_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."message_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_created_by_membership_id_memberships_id_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD CONSTRAINT "outbox_messages_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD CONSTRAINT "outbox_messages_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_messages" ADD CONSTRAINT "outbox_messages_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_refresh_tokens_token_hash_unique" ON "auth_refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "auth_refresh_tokens_user_id_idx" ON "auth_refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_e164_unique" ON "users" USING btree ("phone_e164");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_salon_user_unique" ON "memberships" USING btree ("salon_id","user_id");--> statement-breakpoint
CREATE INDEX "memberships_user_status_idx" ON "memberships" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_salon_phone_unique" ON "clients" USING btree ("salon_id","phone_e164");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_salon_number_unique" ON "clients" USING btree ("salon_id","client_number");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_salon_referral_code_unique" ON "clients" USING btree ("salon_id","referral_code");--> statement-breakpoint
CREATE INDEX "clients_salon_status_created_idx" ON "clients" USING btree ("salon_id","status","created_at");--> statement-breakpoint
CREATE INDEX "clients_referred_by_idx" ON "clients" USING btree ("referred_by_client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "loyalty_cards_client_program_unique" ON "loyalty_cards" USING btree ("client_id","program_id");--> statement-breakpoint
CREATE UNIQUE INDEX "loyalty_cards_token_hash_unique" ON "loyalty_cards" USING btree ("public_token_hash");--> statement-breakpoint
CREATE INDEX "loyalty_cards_salon_client_idx" ON "loyalty_cards" USING btree ("salon_id","client_id");--> statement-breakpoint
CREATE INDEX "loyalty_programs_salon_active_idx" ON "loyalty_programs" USING btree ("salon_id","is_active");--> statement-breakpoint
CREATE INDEX "appointments_salon_starts_status_idx" ON "appointments" USING btree ("salon_id","starts_at","status");--> statement-breakpoint
CREATE INDEX "appointments_client_starts_idx" ON "appointments" USING btree ("client_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "visits_salon_idempotency_unique" ON "visits" USING btree ("salon_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "visits_salon_client_visited_idx" ON "visits" USING btree ("salon_id","client_id","visited_at");--> statement-breakpoint
CREATE INDEX "visits_salon_status_visited_idx" ON "visits" USING btree ("salon_id","status","visited_at");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_tiers_salon_threshold_unique" ON "referral_tiers" USING btree ("salon_id","validated_referrals_required");--> statement-breakpoint
CREATE INDEX "referral_tiers_salon_active_idx" ON "referral_tiers" USING btree ("salon_id","is_active","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "referrals_referred_unique" ON "referrals" USING btree ("salon_id","referred_client_id");--> statement-breakpoint
CREATE INDEX "referrals_referrer_status_idx" ON "referrals" USING btree ("salon_id","referrer_client_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "redemptions_salon_idempotency_unique" ON "redemptions" USING btree ("salon_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "redemptions_reward_idx" ON "redemptions" USING btree ("salon_id","reward_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rewards_source_unique" ON "rewards" USING btree ("salon_id","client_id","source_type","source_id");--> statement-breakpoint
CREATE INDEX "rewards_client_status_idx" ON "rewards" USING btree ("salon_id","client_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "wa_auth_keys_salon_type_id_unique" ON "wa_auth_keys" USING btree ("salon_id","key_type","key_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wa_sessions_salon_unique" ON "wa_sessions" USING btree ("salon_id");--> statement-breakpoint
CREATE INDEX "wa_sessions_status_idx" ON "wa_sessions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "campaigns_salon_status_idx" ON "campaigns" USING btree ("salon_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "consents_salon_client_channel_unique" ON "consents" USING btree ("salon_id","client_id","channel");--> statement-breakpoint
CREATE UNIQUE INDEX "message_templates_salon_code_unique" ON "message_templates" USING btree ("salon_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "outbox_salon_dedupe_unique" ON "outbox_messages" USING btree ("salon_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "outbox_status_next_attempt_idx" ON "outbox_messages" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "outbox_salon_created_idx" ON "outbox_messages" USING btree ("salon_id","created_at");--> statement-breakpoint
CREATE INDEX "subscriptions_salon_status_idx" ON "subscriptions" USING btree ("salon_id","status");--> statement-breakpoint
CREATE INDEX "audit_logs_salon_created_idx" ON "audit_logs" USING btree ("salon_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");