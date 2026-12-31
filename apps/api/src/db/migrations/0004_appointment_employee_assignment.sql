ALTER TABLE "appointments" ADD COLUMN "assigned_membership_id" uuid;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_assigned_membership_id_memberships_id_fk" FOREIGN KEY ("assigned_membership_id") REFERENCES "public"."memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_salon_assigned_idx" ON "appointments" USING btree ("salon_id","assigned_membership_id");
