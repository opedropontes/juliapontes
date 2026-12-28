import type { AbstractIntlMessages } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import { ADMIN_CLIENT_NAMESPACES, PUBLIC_CLIENT_NAMESPACES } from "@/i18n/client-messages";

/**
 * Comportamento do layout admin (`src/app/[locale]/admin/layout.tsx`): o provedor
 * interno precisa receber o dicionário admin filtrado (`adminStudio` + `integrations`
 * + namespaces públicos) para os componentes `"use client"` do Estúdio não caírem em
 * `MISSING_MESSAGE` — o layout `[locale]` deixa de enviar `adminStudio` nas páginas.
 */

const mocks = vi.hoisted(() => ({
  getMessages: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("next-intl/server", () => ({ getMessages: mocks.getMessages }));
vi.mock("next-intl", () => ({
  NextIntlClientProvider: (props: { readonly children?: unknown }) => props.children ?? null,
}));

const { default: AdminLayout } = await import("@/app/[locale]/admin/layout");

/**
 * Executa o layout admin com um dicionário fixo e devolve as props do provedor.
 *
 * @param dictionary Dicionário que `getMessages()` deve resolver.
 * @returns Props recebidas pelo `NextIntlClientProvider` (mock).
 * @throws Nunca lança para o layout válido; propaga erro de renderização.
 * @example
 * const props = await renderAdminLayout(ptMessages);
 * props.messages // => dicionário admin filtrado
 */
async function renderAdminLayout(
  dictionary: unknown,
): Promise<{ readonly messages?: AbstractIntlMessages; readonly children?: unknown }> {
  mocks.getMessages.mockResolvedValue(dictionary);
  const element = (await AdminLayout({ children: "conteudo-admin" })) as {
    readonly props: { readonly messages?: AbstractIntlMessages; readonly children?: unknown };
  };
  return element.props;
}

describe("AdminLayout — dicionário enviado ao cliente do Estúdio", () => {
  it("inclui adminStudio, integrations e os namespaces públicos", async () => {
    const props = await renderAdminLayout(ptMessages);
    const messages = props.messages ?? {};

    expect(messages).toHaveProperty("adminStudio");
    expect(messages).toHaveProperty("integrations");
    for (const ns of PUBLIC_CLIENT_NAMESPACES) {
      expect(messages, `namespace público ${ns} ausente no admin`).toHaveProperty(ns);
    }
    expect(Object.keys(messages).sort()).toEqual([...ADMIN_CLIENT_NAMESPACES].sort());
  });

  it("não envia namespaces que só o servidor usa (legal, about, home, meta)", async () => {
    const props = await renderAdminLayout(itMessages);
    const messages = props.messages ?? {};
    for (const serverOnly of ["legal", "about", "home", "homeExtended", "meta", "nav"]) {
      expect(messages, `${serverOnly} não deveria ir ao cliente`).not.toHaveProperty(serverOnly);
    }
  });

  it("preserva os filhos da página dentro do provedor", async () => {
    const props = await renderAdminLayout(ptMessages);
    expect(props.children).toBe("conteudo-admin");
  });
});
