import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { PgIdentityRepository } from "@/infrastructure/identity/pg-identity.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Integração PostgreSQL — perfil de contato (item 7)", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (databaseUrl) {
      const { db } = getDb(databaseUrl);
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    }
  });

  it("persiste nome, e-mail de contato e telefone e limpa com null", async () => {
    const { db } = getDb(databaseUrl!);
    const id = generateUuidV7();
    const email = `perfil-${Date.now()}@juliapontes.test`;
    await db.insert(users).values({
      id,
      name: "Aluna Perfil",
      email,
      role: "STUDENT",
      preferredLocale: "pt",
    });
    createdUserIds.push(id);

    const repo = new PgIdentityRepository(databaseUrl!);
    const before = await repo.getUserContactProfile(id);
    expect(before).toEqual({
      name: "Aluna Perfil",
      email,
      contactEmail: null,
      phone: null,
      hasCpf: false,
    });

    const now = new Date();
    await repo.updateUserContactProfile(
      id,
      { name: "Aluna Perfil Editada", contactEmail: "contato@perfil.com", phone: "+55 11 99999-0000" },
      now,
    );
    const after = await repo.getUserContactProfile(id);
    expect(after?.name).toBe("Aluna Perfil Editada");
    expect(after?.contactEmail).toBe("contato@perfil.com");
    expect(after?.phone).toBe("+55 11 99999-0000");

    await repo.updateUserContactProfile(
      id,
      { name: "Aluna Perfil Editada", contactEmail: null, phone: null },
      now,
    );

    await repo.updateUserContactProfile(
      id,
      { name: "Aluna Perfil Editada", contactEmail: null, phone: null, cpfCnpjEncrypted: "enc-cpf" },
      now,
    );
    const withCpf = await repo.getUserContactProfile(id);
    expect(withCpf?.hasCpf).toBe(true);
    const cleared = await repo.getUserContactProfile(id);
    expect(cleared?.contactEmail).toBeNull();
    expect(cleared?.phone).toBeNull();

    const missing = await repo.getUserContactProfile(generateUuidV7());
    expect(missing).toBeNull();
  });
});
