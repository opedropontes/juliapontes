"use client";

import { UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminInlineFormPanel, useAdminToast } from "@/components/admin/ui";
import type { AdminClientRecord } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";

export interface ClientCreatePanelProps {
  readonly locale: SupportedLocale;
  readonly onCancel: () => void;
  readonly onCreated: (client: AdminClientRecord) => void;
}

/**
 * Formulário inline de criação manual de cliente (`/admin/clientes`): nome, e-mail de acesso,
 * CPF obrigatório, telefone opcional e idioma do convite. O servidor valida CPF/e-mail e envia
 * o convite por e-mail (token de redefinição de 24h).
 *
 * @param props Locale da interface + handlers de cancelar e cliente criado.
 * @returns Painel `AdminInlineFormPanel` com os campos do cliente.
 * @throws Nunca lança — falhas de API viram toast com a `messageKey` retornada.
 * @example
 * <ClientCreatePanel locale="pt" onCancel={() => setShowCreate(false)} onCreated={handleCreated} />
 */
export function ClientCreatePanel({ locale, onCancel, onCreated }: ClientCreatePanelProps) {
  const t = useTranslations("adminStudio.clients");
  const tStudio = useTranslations("adminStudio");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");
  const [inviteLocale, setInviteLocale] = useState<SupportedLocale>(locale);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          cpf: cpf.trim(),
          phone: phone.trim() || undefined,
          locale: inviteLocale,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.clients.errors.createFailed"),
        });
        return;
      }
      pushToast({ tone: "success", title: t("createSuccess") });
      onCreated(data as unknown as AdminClientRecord);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminInlineFormPanel
      title={t("newTitle")}
      subtitle={t("newSubtitle")}
      submitIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      onCancel={onCancel}
      cancelLabel={tStudio("cancelCta")}
      submitLabel={t("createSubmit")}
      saving={saving}
      savingLabel={tStudio("savingCta")}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="client-create-name" className="text-meta font-medium">
            {t("nameLabel")}
          </label>
          <input
            id="client-create-name"
            type="text"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="jp-input"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="client-create-email" className="text-meta font-medium">
            {t("emailLabel")}
          </label>
          <input
            id="client-create-email"
            type="email"
            required
            maxLength={180}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="jp-input"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="client-create-cpf" className="text-meta font-medium">
            {t("cpfLabel")}
          </label>
          <input
            id="client-create-cpf"
            type="text"
            required
            minLength={11}
            maxLength={14}
            inputMode="numeric"
            autoComplete="off"
            aria-describedby="client-create-cpf-hint"
            value={cpf}
            onChange={(e) => setCpf(e.target.value)}
            className="jp-input tabular-nums"
          />
          <p id="client-create-cpf-hint" className="text-meta text-[var(--admin-text-muted)]">
            {t("cpfHint")}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="client-create-phone" className="text-meta font-medium">
            {t("phoneLabel")}
          </label>
          <input
            id="client-create-phone"
            type="tel"
            maxLength={20}
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="jp-input"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="client-create-locale" className="text-meta font-medium">
            {t("localeLabel")}
          </label>
          <select
            id="client-create-locale"
            value={inviteLocale}
            onChange={(e) => setInviteLocale(e.target.value === "it" ? "it" : "pt")}
            className="jp-input"
          >
            <option value="pt">{t("localePt")}</option>
            <option value="it">{t("localeIt")}</option>
          </select>
        </div>
      </div>
    </AdminInlineFormPanel>
  );
}
