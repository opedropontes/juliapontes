import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

interface RemotePatternLike {
  readonly protocol?: string;
  readonly hostname?: string;
  readonly port?: string;
  readonly pathname?: string;
}

/**
 * Lista os cabeçalhos estáticos configurados em `next.config.ts`.
 *
 * @returns Pares chave/valor de todos os headers declarados.
 * @throws Propaga erro se `headers()` for inválido.
 *
 * @example await configuredHeaderKeys(); // => ["strict-transport-security", ...]
 */
async function configuredHeaderKeys(): Promise<string[]> {
  const entries = (await nextConfig.headers?.()) ?? [];
  return entries.flatMap((entry) => entry.headers.map((header) => header.key.toLowerCase()));
}

describe("next.config.ts — headers de segurança (issue #29)", () => {
  it("não declara CSP estática: a política é gerada por requisição no proxy", async () => {
    const keys = await configuredHeaderKeys();
    expect(keys).not.toContain("content-security-policy");
    expect(keys).toContain("strict-transport-security");
    expect(keys).toContain("x-content-type-options");
    expect(keys).toContain("x-frame-options");
  });

  it("declara images.remotePatterns explícito apenas com CDNs de imagem usados no código", () => {
    const patterns = (nextConfig.images?.remotePatterns ?? []) as readonly RemotePatternLike[];

    expect(patterns.map((pattern) => pattern.hostname).sort()).toEqual(
      ["cdn.pixabay.com", "images.pexels.com", "images.unsplash.com", "plus.unsplash.com"].sort(),
    );
    for (const pattern of patterns) {
      expect(pattern.protocol).toBe("https");
      expect(pattern.port).toBe("");
      expect(pattern.pathname).toBe("/**");
    }
  });
});
