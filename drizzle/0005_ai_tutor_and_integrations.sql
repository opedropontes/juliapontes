CREATE TYPE "public"."ai_message_role" AS ENUM('USER', 'ASSISTANT');--> statement-breakpoint
CREATE TYPE "public"."rag_index_status" AS ENUM('PENDING', 'INDEXING', 'READY', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."rag_scope_type" AS ENUM('GLOBAL_PAID', 'PRODUCT_SPECIFIC');--> statement-breakpoint
CREATE TYPE "public"."rag_source_type" AS ENUM('LESSON_CONTENT', 'PDF_UPLOAD', 'MANUAL_NOTE');--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid,
	"discipline" "product_discipline" DEFAULT 'ITALIAN' NOT NULL,
	"locale" "locale" DEFAULT 'pt' NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" "ai_message_role" NOT NULL,
	"content" text NOT NULL,
	"citations_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"grounded" boolean DEFAULT true NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage_quotas" (
	"user_id" uuid NOT NULL,
	"usage_date_utc" date NOT NULL,
	"messages_count" integer DEFAULT 0 NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_quotas_user_id_usage_date_utc_pk" PRIMARY KEY("user_id","usage_date_utc"),
	CONSTRAINT "ai_usage_quotas_messages_non_negative" CHECK ("ai_usage_quotas"."messages_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "integration_secrets" (
	"provider" text PRIMARY KEY NOT NULL,
	"api_key_encrypted" text,
	"key_hint" text,
	"config_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_tested_at" timestamp with time zone,
	"last_test_status" text,
	"last_test_message" text,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rag_chunks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"document_id" uuid NOT NULL,
	"product_id" uuid,
	"discipline" "product_discipline" DEFAULT 'ITALIAN' NOT NULL,
	"scope_type" "rag_scope_type" DEFAULT 'GLOBAL_PAID' NOT NULL,
	"chunk_index" integer NOT NULL,
	"section_label" text NOT NULL,
	"content" text NOT NULL,
	"token_count" integer DEFAULT 0 NOT NULL,
	"embedding" vector(768) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rag_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"discipline" "product_discipline" DEFAULT 'ITALIAN' NOT NULL,
	"locale" "locale" DEFAULT 'pt' NOT NULL,
	"scope_type" "rag_scope_type" DEFAULT 'GLOBAL_PAID' NOT NULL,
	"product_id" uuid,
	"source_type" "rag_source_type" DEFAULT 'MANUAL_NOTE' NOT NULL,
	"source_ref_id" uuid,
	"raw_content" text NOT NULL,
	"r2_object_key" text,
	"index_status" "rag_index_status" DEFAULT 'PENDING' NOT NULL,
	"embedding_signature" text DEFAULT 'LOCAL_DEV:deterministic:768' NOT NULL,
	"content_hash" text NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"last_indexed_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."ai_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage_quotas" ADD CONSTRAINT "ai_usage_quotas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_secrets" ADD CONSTRAINT "integration_secrets_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rag_chunks" ADD CONSTRAINT "rag_chunks_document_id_rag_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."rag_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rag_chunks" ADD CONSTRAINT "rag_chunks_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rag_documents" ADD CONSTRAINT "rag_documents_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_conversations_user_updated_idx" ON "ai_conversations" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "ai_messages_conversation_created_idx" ON "ai_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_quotas_date_idx" ON "ai_usage_quotas" USING btree ("usage_date_utc");--> statement-breakpoint
CREATE INDEX "rag_chunks_embedding_hnsw_idx" ON "rag_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "rag_chunks_acl_idx" ON "rag_chunks" USING btree ("scope_type","product_id","discipline");--> statement-breakpoint
CREATE INDEX "rag_chunks_document_chunk_idx" ON "rag_chunks" USING btree ("document_id","chunk_index");--> statement-breakpoint
CREATE INDEX "rag_documents_status_enabled_idx" ON "rag_documents" USING btree ("index_status","is_enabled");--> statement-breakpoint
CREATE INDEX "rag_documents_product_scope_idx" ON "rag_documents" USING btree ("scope_type","product_id");