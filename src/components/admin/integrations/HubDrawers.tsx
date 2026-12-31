"use client";

import { MediaProvidersManager } from "@/components/admin/media/MediaProvidersManager";
import type { useMediaProviderKeys } from "@/components/admin/media/useMediaProviderKeys";
import { SideDrawer } from "@/components/admin/ui";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { CreditCard, Image as ImageIcon, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import type { IntegrationModuleId } from "@/application/contracts/admin.contracts";
import { Link } from "@/i18n/navigation";

export interface HubDrawersProps {
  /** Módulo aberto no hub (`media`, `asaas`, `email` ou outro). */
  readonly openModule: IntegrationModuleId | null;
  readonly onClose: () => void;
  /** Controlador de `useMediaProviderKeys` (chaves Unsplash/Pexels/Pixabay). */
  readonly mediaKeys: ReturnType<typeof useMediaProviderKeys>;
  readonly asaasSandbox: boolean;
  readonly resendConfigured: boolean;
  readonly contactEmail: string;
}

/**
 * Drawers informativos do hub de integrações: Bancos de Imagens (`MediaProvidersManager`),
 * Pagamentos Asaas (ambiente + atalho para o comercial) e Envio de E-mails (remetente + contato).
 *
 * @param props Módulo aberto, `onClose`, chaves de mídia e flags de Asaas/e-mail.
 * @returns Fragmento com os `SideDrawer`s de mídia, pagamentos e e-mail.
 * @throws Nunca lança.
 * @example
 * <HubDrawers openModule={openModule} onClose={() => setOpenModule(null)} mediaKeys={mediaKeys}
 *   asaasSandbox={asaasSandbox} resendConfigured={resendConfigured} contactEmail={contactEmail} />
 */
export function HubDrawers({
  openModule,
  onClose,
  mediaKeys,
  asaasSandbox,
  resendConfigured,
  contactEmail,
}: HubDrawersProps) {
  const t = useTranslations();

  return (
    <>
      {/* DRAWER 2: Bancos de Imagens */}
      <SideDrawer
        open={openModule === "media"}
        onClose={onClose}
        title={t("adminStudio.hub.moduleMediaTitle")}
        subtitle={t("adminStudio.mediaProvidersSubtitle")}
        icon={<ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <MediaProvidersManager variant="hub" {...mediaKeys} />
      </SideDrawer>

      {/* DRAWER 5: Pagamentos Asaas */}
      <SideDrawer
        open={openModule === "asaas"}
        onClose={onClose}
        title={t("adminStudio.hub.moduleAsaasTitle")}
        subtitle={t("adminStudio.hub.moduleAsaasDesc")}
        icon={<CreditCard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4 text-body">
            <p className="text-meta font-medium text-[var(--admin-text-muted)]">
              {t("adminStudio.hub.asaasEnvLabel")}
            </p>
            <p className="mt-1 font-semibold text-[var(--admin-text)]">
              {asaasSandbox
                ? t("adminStudio.hub.asaasEnvSandbox")
                : t("adminStudio.hub.asaasEnvProduction")}
            </p>
          </div>
          <EditorialCallout tone="info">{t("adminStudio.hub.asaasNote")}</EditorialCallout>
          <Link
            href="/admin/comercial/condicoes"
            className="inline-flex min-h-control-lg items-center justify-center rounded-control bg-[var(--admin-accent)] px-4 text-body font-medium text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]"
          >
            {t("adminStudio.hub.openCommercialCta")} →
          </Link>
        </div>
      </SideDrawer>

      {/* DRAWER 6: Envio de E-mails */}
      <SideDrawer
        open={openModule === "email"}
        onClose={onClose}
        title={t("adminStudio.hub.moduleEmailTitle")}
        subtitle={t("adminStudio.hub.moduleEmailDesc")}
        icon={<Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <div className="flex flex-col gap-4">
          <div className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4 text-body">
            <div>
              <p className="text-meta font-medium text-[var(--admin-text-muted)]">
                {t("adminStudio.hub.emailSenderLabel")}
              </p>
              <p className="mt-0.5 font-semibold text-[var(--admin-text)]">
                {resendConfigured
                  ? t("adminStudio.resendConnected")
                  : t("adminStudio.resendDemo")}
              </p>
            </div>
            <div>
              <p className="text-meta font-medium text-[var(--admin-text-muted)]">
                {t("adminStudio.hub.emailContactLabel")}
              </p>
              <p className="mt-0.5 font-medium text-[var(--admin-text)]">{contactEmail}</p>
            </div>
          </div>
          <EditorialCallout tone="info">{t("adminStudio.hub.emailNote")}</EditorialCallout>
          <Link
            href="/admin/whatsapp-contato"
            className="inline-flex min-h-control-lg items-center justify-center rounded-control bg-[var(--admin-accent)] px-4 text-body font-medium text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]"
          >
            {t("adminStudio.hub.openSettingsCta")} →
          </Link>
        </div>
      </SideDrawer>
    </>
  );
}
