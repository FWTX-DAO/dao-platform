-- Production already had both indexes before they were recorded here.
CREATE UNIQUE INDEX IF NOT EXISTS "members_email_lower_uniq" ON "members" USING btree (lower("email")) WHERE "members"."email" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_wallet_address_lower_uniq" ON "users" USING btree (lower("wallet_address")) WHERE "users"."wallet_address" IS NOT NULL;