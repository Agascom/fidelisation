CREATE TABLE "ia_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"salon_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"appointment_id" uuid,
	"messages_json" jsonb NOT NULL DEFAULT '[]',
	"status" text NOT NULL DEFAULT 'en_cours',
	"confirmation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ia_conversations_salon_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE restrict ON UPDATE no action,
	CONSTRAINT "ia_conversations_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action,
	CONSTRAINT "ia_conversations_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action
);--> statement-breakpoint
CREATE INDEX "ia_conversations_salon_client_idx" ON "ia_conversations" ("salon_id", "client_id");--> statement-breakpoint
CREATE INDEX "ia_conversations_status_idx" ON "ia_conversations" ("status");
