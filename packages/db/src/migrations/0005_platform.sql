CREATE SCHEMA "agents";
--> statement-breakpoint
CREATE SCHEMA "analytics";
--> statement-breakpoint
CREATE SCHEMA "learn";
--> statement-breakpoint
CREATE SCHEMA "work";
--> statement-breakpoint
CREATE TABLE "agents"."api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"name" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"daily_budget" integer NOT NULL,
	"per_minute_limit" integer NOT NULL,
	"notification_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_key_hash_unique" UNIQUE("key_hash"),
	CONSTRAINT "agent_key_limits" CHECK ("agents"."api_keys"."daily_budget">0 and "agents"."api_keys"."per_minute_limit">0)
);
--> statement-breakpoint
CREATE TABLE "agents"."notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"key_id" text NOT NULL,
	"event_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "notifications_key_id_event_key_unique" UNIQUE("key_id","event_key")
);
--> statement-breakpoint
CREATE TABLE "agents"."usage_events" (
	"id" text PRIMARY KEY NOT NULL,
	"key_id" text NOT NULL,
	"request_id" text NOT NULL,
	"tool" text NOT NULL,
	"input_hash" text NOT NULL,
	"units" integer NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_events_key_id_request_id_unique" UNIQUE("key_id","request_id"),
	CONSTRAINT "agent_usage_units" CHECK ("agents"."usage_events"."units">=0)
);
--> statement-breakpoint
CREATE TABLE "work"."board_events" (
	"board_id" text NOT NULL,
	"sequence" bigint NOT NULL,
	"task_id" text,
	"actor_member_id" text,
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_events_board_id_sequence_pk" PRIMARY KEY("board_id","sequence"),
	CONSTRAINT "board_event_sequence" CHECK ("work"."board_events"."sequence">0)
);
--> statement-breakpoint
CREATE TABLE "work"."board_members" (
	"board_id" text NOT NULL,
	"member_id" text NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "board_members_board_id_member_id_pk" PRIMARY KEY("board_id","member_id"),
	CONSTRAINT "board_member_role" CHECK ("work"."board_members"."role" in ('viewer','contributor','steward'))
);
--> statement-breakpoint
CREATE TABLE "work"."boards" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"default_role" text,
	"event_sequence" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boards_slug_unique" UNIQUE("slug"),
	CONSTRAINT "board_default_role" CHECK ("work"."boards"."default_role" in ('viewer','contributor'))
);
--> statement-breakpoint
CREATE TABLE "learn"."courses" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"tier" text DEFAULT 'free' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"points" integer DEFAULT 25 NOT NULL,
	"skill_slugs" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_id" text NOT NULL,
	"source_revision" text NOT NULL,
	"license" text NOT NULL,
	"attribution" text NOT NULL,
	"source_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "courses_slug_unique" UNIQUE("slug"),
	CONSTRAINT "course_status" CHECK ("learn"."courses"."status" in ('draft','published','retired')),
	CONSTRAINT "course_points" CHECK ("learn"."courses"."points" >= 0),
	CONSTRAINT "course_tier" CHECK ("learn"."courses"."tier" in ('free','paid'))
);
--> statement-breakpoint
CREATE TABLE "learn"."enrollments" (
	"course_id" text NOT NULL,
	"member_id" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "enrollments_course_id_member_id_pk" PRIMARY KEY("course_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "analytics"."job_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"source_key" text NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"lease_token" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "job_outbox_source_key_unique" UNIQUE("source_key"),
	CONSTRAINT "job_state" CHECK ("analytics"."job_outbox"."state" in ('pending','running','completed','failed','cancelled')),
	CONSTRAINT "job_lease_state" CHECK (("analytics"."job_outbox"."state" = 'running') = ("analytics"."job_outbox"."lease_until" is not null and "analytics"."job_outbox"."lease_token" is not null))
);
--> statement-breakpoint
CREATE TABLE "learn"."lab_submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"lesson_id" text NOT NULL,
	"member_id" text NOT NULL,
	"evidence" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewer_member_id" text,
	"feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "lab_review_state" CHECK (("learn"."lab_submissions"."status"='pending' and "learn"."lab_submissions"."reviewed_at" is null and "learn"."lab_submissions"."reviewer_member_id" is null) or
   ("learn"."lab_submissions"."status" in ('approved','changes_requested') and "learn"."lab_submissions"."reviewed_at" is not null and "learn"."lab_submissions"."reviewer_member_id" is not null and "learn"."lab_submissions"."reviewer_member_id" <> "learn"."lab_submissions"."member_id"))
);
--> statement-breakpoint
CREATE TABLE "learn"."lesson_progress" (
	"lesson_id" text NOT NULL,
	"course_id" text NOT NULL,
	"member_id" text NOT NULL,
	"best_score" integer,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_progress_lesson_id_member_id_pk" PRIMARY KEY("lesson_id","member_id"),
	CONSTRAINT "lesson_best_score" CHECK ("learn"."lesson_progress"."best_score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "learn"."lessons" (
	"id" text PRIMARY KEY NOT NULL,
	"course_id" text NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"position" integer NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"external_url" text,
	"quiz" jsonb,
	"review_required" boolean DEFAULT false NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "lessons_course_id_slug_unique" UNIQUE("course_id","slug"),
	CONSTRAINT "lessons_course_id_id_unique" UNIQUE("course_id","id"),
	CONSTRAINT "lesson_kind" CHECK ("learn"."lessons"."kind" in ('reading','quiz','lab','external'))
);
--> statement-breakpoint
CREATE TABLE "member_identities" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_identities_provider_subject_unique" UNIQUE("provider","subject"),
	CONSTRAINT "member_identities_member_id_provider_unique" UNIQUE("member_id","provider"),
	CONSTRAINT "member_identity_provider" CHECK ("member_identities"."provider" in ('github','talent'))
);
--> statement-breakpoint
CREATE TABLE "member_skills" (
	"member_id" text NOT NULL,
	"skill_slug" text NOT NULL,
	"source_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_skills_member_id_skill_slug_source_key_pk" PRIMARY KEY("member_id","skill_slug","source_key")
);
--> statement-breakpoint
CREATE TABLE "point_awards" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"source_key" text NOT NULL,
	"kind" text NOT NULL,
	"points" integer NOT NULL,
	"resource_type" text,
	"resource_id" text,
	"reverses_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "point_awards_source_key_unique" UNIQUE("source_key"),
	CONSTRAINT "point_awards_reverses_id_unique" UNIQUE("reverses_id")
);
--> statement-breakpoint
CREATE TABLE "learn"."quiz_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"lesson_id" text NOT NULL,
	"member_id" text NOT NULL,
	"score" integer NOT NULL,
	"answers" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_attempt_score" CHECK ("learn"."quiz_attempts"."score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learn"."staff_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"author_member_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stamp_reversals" (
	"stamp_id" text PRIMARY KEY NOT NULL,
	"reviewer_member_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stamp_reversal_reason" CHECK (length(btrim("stamp_reversals"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "work"."task_assignments" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"member_id" text NOT NULL,
	"assigned_by" text NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "work"."task_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"author_member_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work"."task_evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"author_member_id" text NOT NULL,
	"body" text NOT NULL,
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agents"."task_leases" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"key_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work"."task_links" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"author_member_id" text NOT NULL,
	"url" text NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work"."task_mentions" (
	"comment_id" text NOT NULL,
	"member_id" text NOT NULL,
	CONSTRAINT "task_mentions_comment_id_member_id_pk" PRIMARY KEY("comment_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "work"."task_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"version" integer NOT NULL,
	"owner_member_id" text NOT NULL,
	"reviewer_member_id" text NOT NULL,
	"decision" text NOT NULL,
	"feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_reviews_task_id_version_unique" UNIQUE("task_id","version"),
	CONSTRAINT "task_review_independent" CHECK ("work"."task_reviews"."owner_member_id" <> "work"."task_reviews"."reviewer_member_id"),
	CONSTRAINT "task_review_decision" CHECK ("work"."task_reviews"."decision" in ('approved','changes_requested'))
);
--> statement-breakpoint
CREATE TABLE "work"."task_subtasks" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"title" text NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work"."tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"board_id" text NOT NULL,
	"creator_member_id" text NOT NULL,
	"owner_member_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"acceptance_criteria" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'backlog' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"labels" text[] DEFAULT '{}'::text[] NOT NULL,
	"due_at" timestamp with time zone,
	"required_course_id" text,
	"agent_eligible" boolean DEFAULT false NOT NULL,
	"open_for_claim" boolean DEFAULT false NOT NULL,
	"reward_points" integer DEFAULT 0 NOT NULL,
	"skill_slugs" text[] DEFAULT '{}'::text[] NOT NULL,
	"position" numeric NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"source_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_source_key_unique" UNIQUE("source_key"),
	CONSTRAINT "tasks_board_id_id_unique" UNIQUE("board_id","id"),
	CONSTRAINT "task_title" CHECK (length(btrim("work"."tasks"."title")) > 0),
	CONSTRAINT "task_version" CHECK ("work"."tasks"."version" >= 1),
	CONSTRAINT "task_status" CHECK ("work"."tasks"."status" in ('backlog','ready','in_progress','review','done','cancelled')),
	CONSTRAINT "task_priority" CHECK ("work"."tasks"."priority" in ('low','normal','high','urgent')),
	CONSTRAINT "task_reward" CHECK ("work"."tasks"."reward_points" between 0 and 500),
	CONSTRAINT "task_open_for_claim" CHECK (not "work"."tasks"."open_for_claim" or "work"."tasks"."status"='ready')
);
--> statement-breakpoint
ALTER TABLE "passport_stamps" ADD COLUMN "source_key" text;--> statement-breakpoint
ALTER TABLE "agents"."api_keys" ADD CONSTRAINT "api_keys_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents"."notifications" ADD CONSTRAINT "notifications_key_id_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "agents"."api_keys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents"."usage_events" ADD CONSTRAINT "usage_events_key_id_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "agents"."api_keys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."board_events" ADD CONSTRAINT "board_events_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "work"."boards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."board_events" ADD CONSTRAINT "board_events_actor_member_id_members_id_fk" FOREIGN KEY ("actor_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."board_events" ADD CONSTRAINT "board_events_board_id_task_id_tasks_board_id_id_fk" FOREIGN KEY ("board_id","task_id") REFERENCES "work"."tasks"("board_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."board_members" ADD CONSTRAINT "board_members_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "work"."boards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."board_members" ADD CONSTRAINT "board_members_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."enrollments" ADD CONSTRAINT "enrollments_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "learn"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."enrollments" ADD CONSTRAINT "enrollments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lab_submissions" ADD CONSTRAINT "lab_submissions_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "learn"."lessons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lab_submissions" ADD CONSTRAINT "lab_submissions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lab_submissions" ADD CONSTRAINT "lab_submissions_reviewer_member_id_members_id_fk" FOREIGN KEY ("reviewer_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lesson_progress" ADD CONSTRAINT "lesson_progress_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lesson_progress" ADD CONSTRAINT "lesson_progress_course_id_lesson_id_lessons_course_id_id_fk" FOREIGN KEY ("course_id","lesson_id") REFERENCES "learn"."lessons"("course_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lesson_progress" ADD CONSTRAINT "lesson_progress_course_id_member_id_enrollments_course_id_member_id_fk" FOREIGN KEY ("course_id","member_id") REFERENCES "learn"."enrollments"("course_id","member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."lessons" ADD CONSTRAINT "lessons_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "learn"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_identities" ADD CONSTRAINT "member_identities_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_skills" ADD CONSTRAINT "member_skills_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_skills" ADD CONSTRAINT "member_skills_skill_slug_skills_slug_fk" FOREIGN KEY ("skill_slug") REFERENCES "public"."skills"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_awards" ADD CONSTRAINT "point_awards_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_awards" ADD CONSTRAINT "point_awards_reverses_id_point_awards_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."point_awards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."quiz_attempts" ADD CONSTRAINT "quiz_attempts_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "learn"."lessons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."quiz_attempts" ADD CONSTRAINT "quiz_attempts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."staff_notes" ADD CONSTRAINT "staff_notes_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn"."staff_notes" ADD CONSTRAINT "staff_notes_author_member_id_members_id_fk" FOREIGN KEY ("author_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamp_reversals" ADD CONSTRAINT "stamp_reversals_stamp_id_passport_stamps_id_fk" FOREIGN KEY ("stamp_id") REFERENCES "public"."passport_stamps"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamp_reversals" ADD CONSTRAINT "stamp_reversals_reviewer_member_id_members_id_fk" FOREIGN KEY ("reviewer_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_assignments" ADD CONSTRAINT "task_assignments_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_assignments" ADD CONSTRAINT "task_assignments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_assignments" ADD CONSTRAINT "task_assignments_assigned_by_members_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_comments" ADD CONSTRAINT "task_comments_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_comments" ADD CONSTRAINT "task_comments_author_member_id_members_id_fk" FOREIGN KEY ("author_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_evidence" ADD CONSTRAINT "task_evidence_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_evidence" ADD CONSTRAINT "task_evidence_author_member_id_members_id_fk" FOREIGN KEY ("author_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents"."task_leases" ADD CONSTRAINT "task_leases_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents"."task_leases" ADD CONSTRAINT "task_leases_key_id_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "agents"."api_keys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_links" ADD CONSTRAINT "task_links_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_links" ADD CONSTRAINT "task_links_author_member_id_members_id_fk" FOREIGN KEY ("author_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_mentions" ADD CONSTRAINT "task_mentions_comment_id_task_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "work"."task_comments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_mentions" ADD CONSTRAINT "task_mentions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_reviews" ADD CONSTRAINT "task_reviews_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_reviews" ADD CONSTRAINT "task_reviews_owner_member_id_members_id_fk" FOREIGN KEY ("owner_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_reviews" ADD CONSTRAINT "task_reviews_reviewer_member_id_members_id_fk" FOREIGN KEY ("reviewer_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."task_subtasks" ADD CONSTRAINT "task_subtasks_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "work"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."tasks" ADD CONSTRAINT "tasks_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "work"."boards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."tasks" ADD CONSTRAINT "tasks_creator_member_id_members_id_fk" FOREIGN KEY ("creator_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."tasks" ADD CONSTRAINT "tasks_owner_member_id_members_id_fk" FOREIGN KEY ("owner_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work"."tasks" ADD CONSTRAINT "tasks_required_course_id_courses_id_fk" FOREIGN KEY ("required_course_id") REFERENCES "learn"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_keys_member" ON "agents"."api_keys" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "agent_usage_budget" ON "agents"."usage_events" USING btree ("key_id","created_at");--> statement-breakpoint
CREATE INDEX "board_events_task" ON "work"."board_events" USING btree ("task_id","sequence");--> statement-breakpoint
CREATE INDEX "enrollments_member" ON "learn"."enrollments" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "job_outbox_ready" ON "analytics"."job_outbox" USING btree ("state","available_at");--> statement-breakpoint
CREATE INDEX "lab_review_queue" ON "learn"."lab_submissions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "lessons_course_position" ON "learn"."lessons" USING btree ("course_id","position");--> statement-breakpoint
CREATE INDEX "point_awards_member_date" ON "point_awards" USING btree ("member_id","created_at");--> statement-breakpoint
CREATE INDEX "quiz_attempts_member_lesson" ON "learn"."quiz_attempts" USING btree ("member_id","lesson_id");--> statement-breakpoint
CREATE INDEX "staff_notes_member" ON "learn"."staff_notes" USING btree ("member_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "task_one_active_owner" ON "work"."task_assignments" USING btree ("task_id") WHERE "work"."task_assignments"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "task_assignments_history" ON "work"."task_assignments" USING btree ("task_id","assigned_at");--> statement-breakpoint
CREATE INDEX "task_comments_task" ON "work"."task_comments" USING btree ("task_id","created_at");--> statement-breakpoint
CREATE INDEX "task_evidence_task" ON "work"."task_evidence" USING btree ("task_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_live_task_lease" ON "agents"."task_leases" USING btree ("task_id") WHERE "agents"."task_leases"."released_at" is null;--> statement-breakpoint
CREATE INDEX "task_leases_expiry" ON "agents"."task_leases" USING btree ("expires_at") WHERE "agents"."task_leases"."released_at" is null;--> statement-breakpoint
CREATE INDEX "task_links_task" ON "work"."task_links" USING btree ("task_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_approval_per_task" ON "work"."task_reviews" USING btree ("task_id") WHERE "work"."task_reviews"."decision"='approved';--> statement-breakpoint
CREATE INDEX "task_subtasks_task" ON "work"."task_subtasks" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "tasks_board_status_position" ON "work"."tasks" USING btree ("board_id","status","position","id");--> statement-breakpoint
CREATE INDEX "tasks_owner_updated" ON "work"."tasks" USING btree ("owner_member_id","updated_at");--> statement-breakpoint
ALTER TABLE "passport_stamps" ADD CONSTRAINT "passport_stamps_source_key_unique" UNIQUE("source_key");
--> statement-breakpoint
-- The active assignment and the owner column must agree at commit, including
-- when an assignment is closed before its replacement is inserted.
CREATE FUNCTION work.require_active_owner(task_key text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM work.tasks t WHERE t.id = task_key
    AND NOT EXISTS (SELECT 1 FROM work.task_assignments a
      WHERE a.task_id=t.id AND a.member_id=t.owner_member_id AND a.ended_at IS NULL)
  ) THEN RAISE EXCEPTION 'Task must have exactly one matching active owner' USING ERRCODE='23514';
  END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION work.check_task_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME='tasks' THEN
    PERFORM work.require_active_owner(NEW.id);
  ELSE
    IF TG_OP <> 'INSERT' THEN PERFORM work.require_active_owner(OLD.task_id); END IF;
    IF TG_OP <> 'DELETE' THEN PERFORM work.require_active_owner(NEW.task_id); END IF;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER task_has_active_owner AFTER INSERT OR UPDATE OF owner_member_id ON work.tasks
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION work.check_task_owner();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER assignment_matches_owner AFTER INSERT OR UPDATE OR DELETE ON work.task_assignments
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION work.check_task_owner();
--> statement-breakpoint
-- Create runtime privilege groups. Operations attaches each new runtime login
-- to its group after checking its inherited and directly granted permissions.
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['dao_platform_api','dao_platform_jobs','dao_talent_intake'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name AND NOT rolcanlogin
        AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolbypassrls
        AND NOT rolreplication AND shobj_description(oid,'pg_authid')='FWTX DAO platform runtime group')
      THEN RAISE EXCEPTION 'Unexpected existing runtime role %',role_name;
      END IF;
    ELSE
      EXECUTE format('CREATE ROLE %I NOLOGIN',role_name);
      EXECUTE format('COMMENT ON ROLE %I IS %L',role_name,'FWTX DAO platform runtime group');
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public,work,learn,agents,analytics,talent TO dao_platform_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA work,learn,agents TO dao_platform_api;
GRANT SELECT, INSERT, UPDATE ON analytics.job_outbox TO dao_platform_api;
GRANT SELECT ON talent.profiles TO dao_platform_api;
-- Scope existing app privileges to DAO tables in snapshot 0004.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users,public.members,public.forum_posts,public.projects,
 public.meeting_notes,public.membership_tiers,public.subscriptions,public.payment_history,public.roles,
 public.permissions,public.role_permissions,public.member_roles,public.member_activities,public.forum_votes,
 public.project_collaborators,public.project_updates,public.documents,public.document_shares,public.document_audit_trail,
 public.innovation_bounties,public.bounty_proposals,public.bounty_comments,public.passport_stamps,
 public.referral_codes,public.referrals,public.referral_rewards,public.member_identities,public.member_skills,
 public.skills TO dao_platform_api;
GRANT SELECT, INSERT ON public.point_awards,public.stamp_reversals TO dao_platform_api;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public,work,learn,agents,analytics,talent TO dao_platform_jobs;
GRANT SELECT ON public.members,public.point_awards,public.member_identities,public.users,talent.profiles TO dao_platform_jobs;
GRANT SELECT (id,is_active,price_cents) ON public.membership_tiers TO dao_platform_jobs;
GRANT SELECT (id,level) ON public.roles TO dao_platform_jobs;
GRANT SELECT (member_id,role_id,is_active,granted_at,expires_at) ON public.member_roles TO dao_platform_jobs;
GRANT SELECT, INSERT, UPDATE ON public.skills,learn.courses,learn.lessons TO dao_platform_jobs;
GRANT SELECT ON ALL TABLES IN SCHEMA work,learn,agents TO dao_platform_jobs;
GRANT INSERT,UPDATE ON work.boards,work.tasks,work.task_assignments,work.board_events,agents.task_leases,agents.notifications TO dao_platform_jobs;
GRANT DELETE ON work.board_events,agents.usage_events,agents.notifications,agents.task_leases TO dao_platform_jobs;
GRANT SELECT,INSERT,UPDATE,DELETE ON analytics.job_outbox TO dao_platform_jobs;
--> statement-breakpoint
GRANT USAGE ON SCHEMA talent,analytics TO dao_talent_intake;
GRANT INSERT ON talent.profiles,analytics.job_outbox TO dao_talent_intake;
--> statement-breakpoint
-- Add permissions to existing installs and create a least-privilege review role.
INSERT INTO public.roles (id,name,display_name,description,level,is_system)
SELECT uuidv7()::text,'learn_reviewer','Learning reviewer','Review labs and read learner reports',0,true
WHERE NOT EXISTS (SELECT 1 FROM public.roles WHERE name='learn_reviewer');
INSERT INTO public.permissions (id,resource,action)
SELECT uuidv7()::text,p.resource,p.action
FROM (VALUES ('learn','review'),('learn','manage'),('learn','export'),('work','manage'),('agents','manage'),('jobs','manage')) p(resource,action)
WHERE NOT EXISTS (SELECT 1 FROM public.permissions x WHERE x.resource=p.resource AND x.action=p.action);
INSERT INTO public.role_permissions (role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE (p.resource,p.action) IN (('learn','review'),('learn','manage'),('learn','export'),('work','manage'),('agents','manage'),('jobs','manage'))
AND (r.name='admin' OR (r.name='learn_reviewer' AND p.resource='learn' AND p.action='review'))
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Serialize the opening snapshot with existing balance writers. The next
-- transaction that writes a balance will see the bridge trigger below.
LOCK TABLE public.members IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO public.point_awards (id,member_id,source_key,kind,points)
SELECT uuidv7()::text,id,'opening:'||id,'opening_balance',contribution_points
FROM public.members WHERE contribution_points <> 0;
--> statement-breakpoint
CREATE VIEW analytics.ledger_drift AS
SELECT m.id AS member_id,m.contribution_points AS balance,coalesce(sum(a.points),0)::bigint AS ledger_total
FROM public.members m LEFT JOIN public.point_awards a ON a.member_id=m.id
GROUP BY m.id,m.contribution_points HAVING m.contribution_points<>coalesce(sum(a.points),0);
CREATE VIEW analytics.monthly_points AS
SELECT member_id,date_trunc('month',created_at AT TIME ZONE 'UTC')::date AS month,sum(points)::bigint AS points
FROM public.point_awards WHERE kind <> 'opening_balance' GROUP BY member_id,2;
CREATE VIEW analytics.course_outcomes AS
SELECT c.id AS course_id,c.slug,count(e.member_id) AS enrolled,count(e.completed_at) AS completed
FROM learn.courses c LEFT JOIN learn.enrollments e ON e.course_id=c.id GROUP BY c.id,c.slug;
GRANT SELECT ON analytics.ledger_drift,analytics.monthly_points,analytics.course_outcomes TO dao_platform_api,dao_platform_jobs;
--> statement-breakpoint
CREATE FUNCTION public.bridge_legacy_points() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  prior_balance integer := CASE WHEN TG_OP='INSERT' THEN 0 ELSE OLD.contribution_points END;
  ledger_total bigint;
  adjustment_id text;
  modern_runtime boolean;
BEGIN
  IF NEW.contribution_points = prior_balance THEN RETURN NEW; END IF;
  SELECT coalesce(sum(points),0) INTO ledger_total FROM public.point_awards WHERE member_id=NEW.id;
  IF current_setting('dao.points_writer',true)='ledger' THEN
    IF ledger_total<>NEW.contribution_points THEN RAISE EXCEPTION 'Award and resulting member balance disagree'; END IF;
    RETURN NEW;
  END IF;

  -- Explicit grant edges also distinguish a preexisting database owner from
  -- a newly provisioned API or jobs login. Superusers otherwise pass every
  -- pg_has_role check even without a runtime group membership.
  WITH RECURSIVE runtime_members(oid) AS (
    SELECT oid FROM pg_roles WHERE rolname IN ('dao_platform_api','dao_platform_jobs','dao_talent_intake')
    UNION
    SELECT a.member FROM pg_auth_members a JOIN runtime_members r ON a.roleid=r.oid
  ) SELECT EXISTS(SELECT 1 FROM runtime_members r JOIN pg_roles u ON u.oid=r.oid
    WHERE u.rolname=session_user OR u.rolname=current_setting('role',true)) INTO modern_runtime;
  IF modern_runtime THEN RAISE EXCEPTION 'Use the points ledger for member balance changes'; END IF;
  IF ledger_total <> prior_balance THEN RAISE EXCEPTION 'Legacy adjustment refused on a member with ledger drift'; END IF;
  adjustment_id := uuidv7()::text;
  INSERT INTO public.point_awards(id,member_id,source_key,kind,points)
  VALUES(adjustment_id,NEW.id,'legacy:'||adjustment_id,'legacy_adjustment',NEW.contribution_points-prior_balance);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.bridge_legacy_points() FROM PUBLIC;
CREATE TRIGGER bridge_legacy_points AFTER INSERT OR UPDATE OF contribution_points ON public.members
FOR EACH ROW EXECUTE FUNCTION public.bridge_legacy_points();
