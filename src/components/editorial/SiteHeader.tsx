import { getTranslations } from "next-intl/server";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";
import type { PublicNavigationLink } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";
import { loadPublicNavigation } from "./public-navigation";
import { loadPublicUiTheme } from "./public-theme";

export interface SiteHeaderProps {
  readonly locale: SupportedLocale;
  readonly currentPath?: string;
  readonly alternateHref?: string;
}

function linkKey(link: PublicNavigationLink): string {
  return link.source === "db" ? `db-${link.id}` : `default-${link.labelKey}`;
}

/**
 * Logo da marca configurado em `/admin/aparencia` (asset da biblioteca de mídia servido por
 * `/api/media/<id>`); `className` alterna claro/escuro via CSS (`jp-brand-logo-*`).
 */
function BrandLogo({
  assetId,
  alt,
  className,
}: {
  readonly assetId: string;
  readonly alt: string;
  readonly className: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/media/${assetId}`} alt={alt} className={className} />
  );
}

/**
 * Cabeçalho editorial bilíngue compartilhado por todas as páginas públicas (Design System §6).
 * Os itens do menu vêm de `loadPublicNavigation` (que consulta `getPublicNavigation` —
 * configuráveis em `/admin/textos`; fallback para `nav.*` quando a tabela está vazia) —
 * nenhum rótulo/destino fixo em JSX.
 */
export async function SiteHeader({
  locale,
  currentPath = "/",
  alternateHref,
}: SiteHeaderProps) {
  const tNav = await getTranslations("nav");
  const tTheme = await getTranslations("theme");
  const otherLocale = locale === "pt" ? "it" : "pt";
  const navigation = await loadPublicNavigation(locale);
  const { brand } = await loadPublicUiTheme();
  const hasBrandLogo = brand.logoLightAssetId !== null || brand.logoDarkAssetId !== null;
  const bothLogos = brand.logoLightAssetId !== null && brand.logoDarkAssetId !== null;
  const brandAlt =
    (locale === "it"
      ? brand.logoAltIt || brand.logoAltPt
      : brand.logoAltPt || brand.logoAltIt) || tNav("brandName");

  const labelOf = (link: PublicNavigationLink): string =>
    link.source === "db" ? link.label : tNav(link.labelKey);

  return (
    <header className="border-b border-[var(--color-hairline)] bg-[var(--color-canvas)]">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="group focus-visible:rounded-sm">
          {hasBrandLogo ? (
            <span className="flex items-center">
              {brand.logoLightAssetId ? (
                <BrandLogo
                  assetId={brand.logoLightAssetId}
                  alt={brandAlt}
                  className={bothLogos ? "jp-brand-logo-light h-8 w-auto" : "h-8 w-auto"}
                />
              ) : null}
              {brand.logoDarkAssetId ? (
                <BrandLogo
                  assetId={brand.logoDarkAssetId}
                  alt={brandAlt}
                  className={bothLogos ? "jp-brand-logo-dark h-8 w-auto" : "h-8 w-auto"}
                />
              ) : null}
            </span>
          ) : (
            <>
              <p className="font-serif text-reading font-semibold leading-6 text-[var(--color-primary)] group-hover:text-[var(--color-brand-primary)]">
                {tNav("brandName")}
              </p>
              <p className="text-meta text-[var(--color-secondary)]">{tNav("brandSubtitle")}</p>
            </>
          )}
        </Link>

        <nav
          aria-label={tNav("mainNavLabel")}
          className="hidden items-center gap-6 text-body lg:flex"
        >
          {navigation.header.map((link) =>
            link.href.startsWith("https://") ? (
              <a
                key={linkKey(link)}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
              >
                {labelOf(link)}
              </a>
            ) : (
              <Link
                key={linkKey(link)}
                href={link.href}
                className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
              >
                {labelOf(link)}
              </Link>
            ),
          )}
        </nav>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="hidden sm:block">
            <ReadingThemeControl
              label={tTheme("label")}
              lightLabel={tTheme("light")}
              sepiaLabel={tTheme("sepia")}
              darkLabel={tTheme("dark")}
              systemLabel={tTheme("system")}
            />
          </div>
          <Link
            href={alternateHref ?? currentPath}
            locale={otherLocale}
            aria-label={`${tNav("switchLanguageText")} — ${tNav("switchLanguageLabel")}`}
            className="rounded-pill bg-[var(--color-subtle)] px-3 py-1.5 text-meta font-semibold text-[var(--color-primary)] hover:bg-[var(--color-hairline)]"
          >
            {tNav("switchLanguageText")}
          </Link>
          <Link
            href="/aluno"
            className="rounded-sm bg-[var(--color-brand-primary)] px-4 py-2 text-body font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
          >
            {tNav("studentArea")}
          </Link>
        </div>
      </div>

      {/* Navegação móvel limpa sem depender de JS extra */}
      <nav
        aria-label={tNav("mobileNavLabel")}
        className="flex flex-wrap items-center gap-4 border-t border-[var(--color-hairline)] px-6 py-2.5 text-meta lg:hidden"
      >
        {navigation.header.map((link) =>
          link.href.startsWith("https://") ? (
            <a
              key={linkKey(link)}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]"
            >
              {labelOf(link)}
            </a>
          ) : (
            <Link
              key={linkKey(link)}
              href={link.href}
              className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]"
            >
              {labelOf(link)}
            </Link>
          ),
        )}
      </nav>
    </header>
  );
}
