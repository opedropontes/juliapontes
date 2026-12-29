import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { LeadsService } from "@/application/leads/leads.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { EmailProviderPort } from "@/domain/ports/security.ports";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  leadNotes,
  leadStages,
  leads,
  passwordResetTokens,
  users,
} from "@/infrastructure/db/schema";
import { PgLeadsRepository } from "@/infrastructure/leads/pg-leads.repository";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Comercial: kanban de leads (issue #111)",
  () => {
    const createdStageIds: string[] = [];
    const createdLeadIds: string[] = [];
    const createdUserIds: string[] = [];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });
    const leadsRepo = new PgLeadsRepository(databaseUrl ?? "");
    const adminRepo = new PgAdminRepository(databaseUrl ?? "");

    const ctx = {
      clientIp: "127.0.0.1",
      origin: "http://localhost:3001",
      userAgent: "vitest-leads",
    };

    function makeService(actor?: AuthenticatedActor): LeadsService {
      const adminService = new AdminService({
        repo: adminRepo,
        storage: new CloudflareR2StorageAdapter({
          accountId: undefined,
          accessKeyId: undefined,
          secretAccessKey: undefined,
          bucket: undefined,
          isProductionHttps: false,
        }),
        optimizer: new SharpImageOptimizerAdapter(),
        stockMedia: new StockMediaHttpAdapter(false),
        cipher,
        clock: { now: () => new Date() },
        envMediaKeys: {},
        resendConfigured: true,
        emailProvider: {
          sendPasswordResetEmail: async () => ok(undefined),
        } as unknown as EmailProviderPort,
        appUrl: "https://app.juliapontes.test",
      });
      void actor;
      return new LeadsService({
        repo: leadsRepo,
        clock: { now: () => new Date() },
        clientCreator: adminService,
      });
    }

    function makeActor(id: string, role: "ADMIN" | "EDITOR", twoFactor: boolean): AuthenticatedActor {
      const now = new Date();
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: twoFactor ? now : null,
        user: {
          id,
          name: role === "ADMIN" ? "Admin Leads" : "Editor Leads",
          email: `${role.toLowerCase()}-leads-${Date.now()}@juliapontes.test`,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
          preferredLocale: "pt",
          phone: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      };
    }

    async function seedActorUser(role: "ADMIN" | "EDITOR"): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      const now = new Date();
      await db.insert(users).values({
        id,
        name: role === "ADMIN" ? "Admin Leads" : "Editor Leads",
        email: `${role.toLowerCase()}-leads-${id.slice(-8)}@juliapontes.test`,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return id;
    }

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdLeadIds.length > 0) {
        await db.delete(leadNotes).where(inArray(leadNotes.leadId, createdLeadIds));
        await db.delete(leads).where(inArray(leads.id, createdLeadIds));
      }
      if (createdStageIds.length > 0) {
        await db.delete(leadStages).where(inArray(leadStages.id, createdStageIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(passwordResetTokens).where(inArray(passwordResetTokens.userId, createdUserIds));
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("seed da migração 0023 criou as 5 etapas padrão (Novo, Contatado, Proposta, Cliente isWon, Perdido isLost)", async () => {
      const service = makeService();
      const adminId = await seedActorUser("ADMIN");
      const res = await service.listStages(makeActor(adminId, "ADMIN", true));
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const byName = new Map(res.data.map((stage) => [stage.name, stage]));
      expect(byName.get("Novo")?.position).toBe(0);
      expect(byName.get("Contatado")?.position).toBe(1);
      expect(byName.get("Proposta")?.position).toBe(2);
      expect(byName.get("Cliente")?.isWon).toBe(true);
      expect(byName.get("Cliente")?.isLost).toBe(false);
      expect(byName.get("Perdido")?.isLost).toBe(true);
      expect(byName.get("Perdido")?.isWon).toBe(false);
    });

    it("exige commercial:manage_leads: EDITOR → FORBIDDEN e ADMIN sem 2FA → TWO_FACTOR_REQUIRED", async () => {
      const service = makeService();
      const editorId = await seedActorUser("EDITOR");
      const adminId = await seedActorUser("ADMIN");
      const editorRes = await service.getBoard(makeActor(editorId, "EDITOR", false));
      expect(editorRes.ok).toBe(false);
      if (!editorRes.ok) expect(editorRes.error.code).toBe("FORBIDDEN");
      const no2fa = await service.getBoard(makeActor(adminId, "ADMIN", false));
      expect(no2fa.ok).toBe(false);
      if (!no2fa.ok) expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");
    });

    it("CRUD de etapas: cria no fim, renomeia, exclusividade isWon/isLost e reordena (restaura a ordem original)", async () => {
      const adminId = await seedActorUser("ADMIN");
      const actor = makeActor(adminId, "ADMIN", true);
      const service = makeService();

      const before = await service.listStages(actor);
      expect(before.ok).toBe(true);
      if (!before.ok) return;
      const originalIds = before.data.map((stage) => stage.id);

      const created = await service.createStage(actor, {
        name: `Negociação ${Date.now()}`,
        color: "#336699",
        isWon: false,
        isLost: true,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      createdStageIds.push(created.data.id);
      expect(created.data.position).toBe(
        Math.max(...before.data.map((stage) => stage.position)) + 1,
      );
      expect(created.data.color).toBe("#336699");
      expect(created.data.isLost).toBe(true);

      const won = await service.updateStage(actor, created.data.id, { isWon: true });
      expect(won.ok).toBe(true);
      if (won.ok) {
        expect(won.data.isWon).toBe(true);
        expect(won.data.isLost).toBe(false);
      }

      // Reordena todas as etapas (permutação exata) e restaura na sequência.
      const allIds = [...originalIds, created.data.id];
      const rotated = [...allIds.slice(1), allIds[0]!];
      const reordered = await service.reorderStages(actor, { stageIds: rotated });
      expect(reordered.ok).toBe(true);
      if (reordered.ok) {
        expect(reordered.data.map((stage) => stage.id)).toEqual(rotated);
        expect(reordered.data.map((stage) => stage.position)).toEqual(
          rotated.map((_, index) => index),
        );
      }
      const restored = await service.reorderStages(actor, { stageIds: allIds });
      expect(restored.ok).toBe(true);

      const mismatch = await service.reorderStages(actor, { stageIds: originalIds });
      expect(mismatch.ok).toBe(false);
      if (!mismatch.ok) expect(mismatch.error.httpStatus).toBe(422);

      const missing = await service.updateStage(actor, generateUuidV7(), { name: "Não existe" });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.httpStatus).toBe(404);
    });

    it("cria leads (fim da etapa), move com position, renumera, anota histórico e exclui (soft)", async () => {
      const adminId = await seedActorUser("ADMIN");
      const actor = makeActor(adminId, "ADMIN", true);
      const service = makeService();

      const stages = await service.listStages(actor);
      expect(stages.ok).toBe(true);
      if (!stages.ok) return;
      const stageA = stages.data[0]!;
      const stageB = stages.data[1]!;

      const n1 = await service.createLead(actor, { name: "Lead Um", locale: "pt", stageId: stageA.id });
      const n2 = await service.createLead(actor, { name: "Lead Dois", locale: "pt", stageId: stageA.id });
      const n3 = await service.createLead(actor, { name: "Lead Três", locale: "pt", stageId: stageA.id });
      expect(n1.ok && n2.ok && n3.ok).toBe(true);
      if (!n1.ok || !n2.ok || !n3.ok) return;
      createdLeadIds.push(n1.data.id, n2.data.id, n3.data.id);
      expect(n1.data.position).toBeLessThan(n2.data.position);
      expect(n2.data.position).toBeLessThan(n3.data.position);

      // Move o terceiro para o topo da mesma etapa → [n3, n1, n2] com posições 0,1,2.
      const reordered = await service.updateLead(actor, n3.data.id, { stageId: stageA.id, position: 0 });
      expect(reordered.ok).toBe(true);
      if (!reordered.ok) return;
      expect(reordered.data.position).toBe(0);

      const listAfter = await service.listLeads(actor);
      expect(listAfter.ok).toBe(true);
      if (!listAfter.ok) return;
      const stageALeads = listAfter.data
        .filter((lead) => lead.stageId === stageA.id && [n1.data.id, n2.data.id, n3.data.id].includes(lead.id))
        .sort((a, b) => a.position - b.position);
      expect(stageALeads.map((lead) => lead.id)).toEqual([n3.data.id, n1.data.id, n2.data.id]);
      expect(stageALeads.map((lead) => lead.position)).toEqual([0, 1, 2]);

      // Move n1 para o fim da etapa B (sem position) e devolve a etapa A sem buracos.
      const moved = await service.updateLead(actor, n1.data.id, { stageId: stageB.id });
      expect(moved.ok).toBe(true);
      if (moved.ok) expect(moved.data.stageId).toBe(stageB.id);

      const afterMove = await service.listLeads(actor);
      if (afterMove.ok) {
        const remaining = afterMove.data
          .filter((lead) => lead.stageId === stageA.id && [n2.data.id, n3.data.id].includes(lead.id))
          .sort((a, b) => a.position - b.position);
        expect(remaining.map((lead) => lead.id)).toEqual([n3.data.id, n2.data.id]);
        expect(remaining.map((lead) => lead.position)).toEqual([0, 1]);
      }

      // Detalhe + histórico.
      const note = await service.addNote(actor, n3.data.id, { body: "Ligou: quer o plano anual." });
      expect(note.ok).toBe(true);
      if (note.ok) {
        expect(note.data.authorUserId).toBe(adminId);
        expect(note.data.authorName).toBe("Admin Leads");
      }
      const detail = await service.getLead(actor, n3.data.id);
      expect(detail.ok).toBe(true);
      if (detail.ok) {
        expect(detail.data.notes.map((n) => n.body)).toContain("Ligou: quer o plano anual.");
        expect(detail.data.notesCount).toBe(1);
      }

      // Exclusão lógica: some do quadro e do detalhe.
      const deleted = await service.deleteLead(actor, n2.data.id);
      expect(deleted.ok).toBe(true);
      const missing = await service.getLead(actor, n2.data.id);
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.httpStatus).toBe(404);

      const noStage = await service.createLead(actor, {
        name: "Lead Fantasma",
        locale: "pt",
        stageId: generateUuidV7(),
      });
      expect(noStage.ok).toBe(false);
      if (!noStage.ok) expect(noStage.error.messageKey).toBe("adminStudio.leads.errors.stageNotFound");
    });

    it("exclui etapa vazia (reaproveita lead soft-deleted na primeira etapa restante) e recusa etapa com lead ativo", async () => {
      const adminId = await seedActorUser("ADMIN");
      const actor = makeActor(adminId, "ADMIN", true);
      const service = makeService();

      const temp = await service.createStage(actor, {
        name: `Temp ${Date.now()}`,
        isWon: false,
        isLost: false,
      });
      expect(temp.ok).toBe(true);
      if (!temp.ok) return;
      createdStageIds.push(temp.data.id);

      const leadRes = await service.createLead(actor, {
        name: "Lead da Temp",
        locale: "pt",
        stageId: temp.data.id,
      });
      expect(leadRes.ok).toBe(true);
      if (!leadRes.ok) return;
      createdLeadIds.push(leadRes.data.id);

      const blocked = await service.deleteStage(actor, temp.data.id);
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.error.httpStatus).toBe(409);
        expect(blocked.error.messageKey).toBe("adminStudio.leads.errors.stageHasLeads");
      }

      const deletedLead = await service.deleteLead(actor, leadRes.data.id);
      expect(deletedLead.ok).toBe(true);

      const removed = await service.deleteStage(actor, temp.data.id);
      expect(removed.ok).toBe(true);

      const { db } = getDb(databaseUrl!);
      const rows = await db.select({ stageId: leads.stageId }).from(leads).where(eq(leads.id, leadRes.data.id));
      expect(rows[0]?.stageId).not.toBe(temp.data.id);

      const again = await service.deleteStage(actor, temp.data.id);
      expect(again.ok).toBe(false);
      if (!again.ok) expect(again.error.httpStatus).toBe(404);
      // Não precisa mais limpar a etapa criada (já removida).
      const index = createdStageIds.indexOf(temp.data.id);
      if (index >= 0) createdStageIds.splice(index, 1);
    });

    it("converte lead em cliente/aluno pelo fluxo de Clientes e move para a etapa isWon", async () => {
      const adminId = await seedActorUser("ADMIN");
      const actor = makeActor(adminId, "ADMIN", true);
      const service = makeService();

      const email = `lead-conv-${Date.now()}@juliapontes.test`;
      const created = await service.createLead(actor, {
        name: "Maria Convertida",
        email,
        phone: "+55 (11) 99999-0000",
        locale: "pt",
        source: "Instagram",
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      createdLeadIds.push(created.data.id);

      const converted = await service.convertLead(
        actor,
        created.data.id,
        { cpf: "529.982.247-25" },
        ctx,
      );
      expect(converted.ok).toBe(true);
      if (!converted.ok) return;
      createdUserIds.push(converted.data.client.id);
      expect(converted.data.client.email).toBe(email);
      expect(converted.data.client.kind).toBe("FREE");
      expect(converted.data.lead.convertedUserId).toBe(converted.data.client.id);
      expect(converted.data.lead.convertedAt).not.toBeNull();

      const stages = await service.listStages(actor);
      if (stages.ok) {
        const wonStage = stages.data.find((stage) => stage.isWon);
        expect(wonStage).toBeDefined();
        expect(converted.data.lead.stageId).toBe(wonStage?.id);
      }

      const { db } = getDb(databaseUrl!);
      const userRows = await db
        .select({ role: users.role, cpf: users.cpfCnpjEncrypted })
        .from(users)
        .where(eq(users.id, converted.data.client.id));
      expect(userRows[0]?.role).toBe("STUDENT");
      expect(userRows[0]?.cpf).not.toBeNull();

      const again = await service.convertLead(actor, created.data.id, { cpf: "529.982.247-25" }, ctx);
      expect(again.ok).toBe(false);
      if (!again.ok) {
        expect(again.error.httpStatus).toBe(409);
        expect(again.error.messageKey).toBe("adminStudio.leads.errors.alreadyConverted");
      }

      const noEmail = await service.createLead(actor, { name: "Sem E-mail", locale: "pt" });
      expect(noEmail.ok).toBe(true);
      if (noEmail.ok) {
        createdLeadIds.push(noEmail.data.id);
        const res = await service.convertLead(actor, noEmail.data.id, { cpf: "529.982.247-25" }, ctx);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.messageKey).toBe("adminStudio.leads.errors.emailRequired");
      }
    });
  },
);
