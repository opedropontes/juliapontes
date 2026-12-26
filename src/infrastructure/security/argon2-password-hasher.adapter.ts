import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import type { PasswordHasherPort } from "@/domain/ports/security.ports";

/**
 * Parâmetros OWASP recomendados para Argon2id em servidores com memória controlada
 * (OCI Always Free ARM64): 19 MiB, 2 iterações, paralelismo 1, tag 32 bytes.
 */
const DEFAULT_MEMORY_KIB = 19_456;
const DEFAULT_PASSES = 2;
const DEFAULT_PARALLELISM = 1;
const DEFAULT_TAG_LENGTH = 32;
const SALT_BYTES = 16;

const MAX_VERIFY_MEMORY_KIB = 65_536;
const MAX_VERIFY_PASSES = 10;
const MAX_VERIFY_PARALLELISM = 4;

function runArgon2id(params: {
  readonly password: string;
  readonly salt: Buffer;
  readonly memory: number;
  readonly passes: number;
  readonly parallelism: number;
  readonly tagLength: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: params.password,
        nonce: params.salt,
        memory: params.memory,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function toBase64NoPad(buf: Buffer): string {
  return buf.toString("base64").replace(/=+$/u, "");
}

function fromBase64NoPad(value: string): Buffer {
  const padLen = (4 - (value.length % 4)) % 4;
  return Buffer.from(value + "=".repeat(padLen), "base64");
}

/**
 * Adaptador Argon2id usando `node:crypto` nativo (OpenSSL 3.5 em Node 24.7+),
 * sem addons C++/node-gyp — 100% compatível com `linux/arm64` no Coolify/OCI.
 * Formato PHC padrão: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`.
 */
export class Argon2idPasswordHasher implements PasswordHasherPort {
  async hash(plainPassword: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const derived = await runArgon2id({
      password: plainPassword,
      salt,
      memory: DEFAULT_MEMORY_KIB,
      passes: DEFAULT_PASSES,
      parallelism: DEFAULT_PARALLELISM,
      tagLength: DEFAULT_TAG_LENGTH,
    });

    return `$argon2id$v=19$m=${DEFAULT_MEMORY_KIB},t=${DEFAULT_PASSES},p=${DEFAULT_PARALLELISM}$${toBase64NoPad(salt)}$${toBase64NoPad(derived)}`;
  }

  async verify(plainPassword: string, encodedHash: string): Promise<boolean> {
    const parts = encodedHash.split("$");
    // Formato PHC: ["", "argon2id", "v=19", "m=...,t=...,p=...", "<salt>", "<hash>"]
    if (parts.length !== 6 || parts[1] !== "argon2id" || parts[2] !== "v=19") {
      return false;
    }

    const paramSegment = parts[3];
    const saltB64 = parts[4];
    const hashB64 = parts[5];
    if (!paramSegment || !saltB64 || !hashB64) {
      return false;
    }

    const paramMatch = /^m=(\d+),t=(\d+),p=(\d+)$/u.exec(paramSegment);
    if (!paramMatch) {
      return false;
    }

    const memory = Number(paramMatch[1]);
    const passes = Number(paramMatch[2]);
    const parallelism = Number(paramMatch[3]);

    if (
      !Number.isInteger(memory) ||
      !Number.isInteger(passes) ||
      !Number.isInteger(parallelism) ||
      memory < 1024 ||
      memory > MAX_VERIFY_MEMORY_KIB ||
      passes < 1 ||
      passes > MAX_VERIFY_PASSES ||
      parallelism < 1 ||
      parallelism > MAX_VERIFY_PARALLELISM
    ) {
      return false;
    }

    const salt = fromBase64NoPad(saltB64);
    const expectedHash = fromBase64NoPad(hashB64);
    if (salt.length < 8 || expectedHash.length < 16 || expectedHash.length > 64) {
      return false;
    }

    try {
      const actualHash = await runArgon2id({
        password: plainPassword,
        salt,
        memory,
        passes,
        parallelism,
        tagLength: expectedHash.length,
      });

      if (actualHash.length !== expectedHash.length) {
        return false;
      }

      return timingSafeEqual(actualHash, expectedHash);
    } catch {
      return false;
    }
  }
}
