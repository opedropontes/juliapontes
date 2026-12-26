CREATE TYPE "public"."booking_status" AS ENUM('HOLD', 'CONFIRMED', 'RESCHEDULED', 'CANCELED_BY_STUDENT', 'CANCELED_BY_TEACHER', 'COMPLETED', 'NO_SHOW');--> statement-breakpoint
CREATE TYPE "public"."outbox_job_status" AS ENUM('PENDING', 'RUNNING', 'COMPLETED', 'DEAD_LETTER');--> statement-breakpoint
CREATE TYPE "public"."outbox_job_type" AS ENUM('SEND_EMAIL', 'INDEX_RAG_DOC', 'CREATE_MEETING_LINK', 'CANCEL_MEETING_EVENT', 'RECONCILE_ASAAS', 'SEND_LESSON_REMINDER');--> statement-breakpoint
CREATE TABLE "availability_blocks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_blocks_valid_range" CHECK ("availability_blocks"."ends_at" > "availability_blocks"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "availability_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"weekday" integer NOT NULL,
	"start_time_local" text NOT NULL,
	"end_time_local" text NOT NULL,
	"timezone" text DEFAULT 'America/Sao_Paulo' NOT NULL,
	"slot_duration_minutes" integer DEFAULT 60 NOT NULL,
	"buffer_minutes" integer DEFAULT 15 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_rules_weekday_range" CHECK ("availability_rules"."weekday" >= 0 AND "availability_rules"."weekday" <= 6),
	CONSTRAINT "availability_rules_duration_range" CHECK ("availability_rules"."slot_duration_minutes" >= 30 AND "availability_rules"."slot_duration_minutes" <= 120),
	CONSTRAINT "availability_rules_buffer_range" CHECK ("availability_rules"."buffer_minutes" >= 0 AND "availability_rules"."buffer_minutes" <= 60)
);
--> statement-breakpoint
CREATE TABLE "outbox_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"job_type" "outbox_job_type" NOT NULL,
	"dedupe_key" text,
	"payload_json" jsonb NOT NULL,
	"status" "outbox_job_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"locked_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "private_lesson_bookings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"student_user_id" uuid NOT NULL,
	"discipline" "product_discipline" DEFAULT 'ITALIAN' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"slot_range" "tstzrange" NOT NULL,
	"student_timezone" text DEFAULT 'America/Sao_Paulo' NOT NULL,
	"status" "booking_status" DEFAULT 'CONFIRMED' NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"meeting_provider" "meeting_provider" DEFAULT 'ZOOM' NOT NULL,
	"meeting_join_url" text,
	"meeting_external_id" text,
	"google_calendar_event_id" text,
	"student_notes" text,
	"idempotency_key" text NOT NULL,
	"rescheduled_from_booking_id" uuid,
	"canceled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "private_lesson_bookings_valid_range" CHECK ("private_lesson_bookings"."ends_at" > "private_lesson_bookings"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "availability_blocks" ADD CONSTRAINT "availability_blocks_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "private_lesson_bookings" ADD CONSTRAINT "private_lesson_bookings_student_user_id_users_id_fk" FOREIGN KEY ("student_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "private_lesson_bookings" ADD CONSTRAINT "private_lesson_bookings_rescheduled_from_booking_id_private_lesson_bookings_id_fk" FOREIGN KEY ("rescheduled_from_booking_id") REFERENCES "public"."private_lesson_bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_blocks_range_idx" ON "availability_blocks" USING btree ("starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "availability_rules_weekday_active_idx" ON "availability_rules" USING btree ("weekday","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "outbox_jobs_dedupe_key_unique_idx" ON "outbox_jobs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "outbox_jobs_status_next_run_idx" ON "outbox_jobs" USING btree ("status","next_run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "private_lesson_bookings_idempotency_unique_idx" ON "private_lesson_bookings" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "private_lesson_bookings_student_starts_idx" ON "private_lesson_bookings" USING btree ("student_user_id","starts_at");--> statement-breakpoint
CREATE INDEX "private_lesson_bookings_status_starts_idx" ON "private_lesson_bookings" USING btree ("status","starts_at");--> statement-breakpoint
ALTER TABLE "private_lesson_bookings" ADD CONSTRAINT "private_lesson_bookings_no_overlap_active" EXCLUDE USING gist ("slot_range" WITH &&) WHERE ("status" IN ('HOLD', 'CONFIRMED'));