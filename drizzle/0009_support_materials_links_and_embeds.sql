-- Migração 0009: Link externo em Materiais de Apoio e suporte a URLs incorporadas de áudio (Spotify/SoundCloud/Deezer)
ALTER TYPE "free_resource_type" ADD VALUE IF NOT EXISTS 'EXTERNAL_LINK';
--> statement-breakpoint
ALTER TABLE "support_materials" ADD COLUMN IF NOT EXISTS "external_url" text;
