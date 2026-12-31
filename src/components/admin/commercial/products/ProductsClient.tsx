"use client";

import { Package, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AdminActionButton, EmptyStateCard, useAdminApi, useAdminToast } from "@/components/admin/ui";
import type { UpsertProductInput } from "@/application/contracts/admin.contracts";
import type {
  AdminCommercialRuleRecord,
  AdminProductCourseSummary,
  AdminSellableOptions,
} from "@/domain/admin/types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";
import { ProductForm } from "./ProductForm";

export interface ProductsClientProps {
  readonly locale: SupportedLocale;
  readonly initialProducts: readonly AdminProductCourseSummary[];
  readonly sellableOptions: AdminSellableOptions;
  readonly commercialRules: readonly AdminCommercialRuleRecord[];
}

/**
 * Cliente de `/admin/comercial/produtos` (Estúdio IA v2, Fase 4 — `juliapontes#111`):
 * lista os produtos (casca comercial + formato legado, preço, parcelas, créditos e status)
 * e abre o formulário inline para criar/editar via `/api/admin/products`.
 *
 * @param props Produtos, opções de entidades vendáveis e regras comerciais do servidor.
 * @returns Lista de produtos com formulário inline de criação/edição.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ProductsClient locale="pt" initialProducts={products} sellableOptions={options} commercialRules={rules} />
 */
export function ProductsClient({
  locale,
  initialProducts,
  sellableOptions,
  commercialRules,
}: ProductsClientProps) {
  const t = useTranslations();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const [products, setProducts] = useState<readonly AdminProductCourseSummary[]>(initialProducts);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<AdminProductCourseSummary | null>(null);
  const [saving, setSaving] = useState(false);

  function labelFor(option: { readonly labelPt: string; readonly labelIt: string }): string {
    return locale === "it" ? option.labelIt : option.labelPt;
  }

  function sellableLabel(product: AdminProductCourseSummary): string {
    if (!product.sellableType) return t("adminStudio.products.sellableNoneBadge");
    const typeLabel = t(`adminStudio.enums.productSellable.${product.sellableType}` as never);
    if (!product.sellableId) return typeLabel;
    const pool =
      product.sellableType === "COURSE"
        ? sellableOptions.courses
        : product.sellableType === "MATERIAL"
          ? sellableOptions.materials
          : product.sellableType === "LESSON"
            ? sellableOptions.lessons
            : [];
    const option = pool.find((item) => item.id === product.sellableId);
    return option ? `${typeLabel} · ${labelFor(option)}` : typeLabel;
  }

  async function refreshProducts(): Promise<void> {
    const res = await api.request<{ products: readonly AdminProductCourseSummary[] }>(
      "/api/admin/courses",
    );
    if (res.ok && res.data?.products) setProducts(res.data.products);
  }

  async function handleSave(input: UpsertProductInput): Promise<void> {
    setSaving(true);
    try {
      const productId = input.id;
      const res = await api.request(
        productId ? `/api/admin/products/${productId}` : "/api/admin/products",
        { method: productId ? "PUT" : "POST", body: input },
      );
      if (!res.ok) return api.errorToast(res);
      await refreshProducts();
      setFormOpen(false);
      setEditingProduct(null);
      pushToast({ tone: "success", title: t("adminStudio.products.saved") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <AdminActionButton
          type="button"
          variant="primary"
          icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
          label={t("adminStudio.products.newCta")}
          tooltip={t("adminStudio.products.newCta")}
          onClick={() => {
            setEditingProduct(null);
            setFormOpen(true);
          }}
        />
      </div>

      {formOpen ? (
        <ProductForm
          key={editingProduct?.id ?? "new"}
          product={editingProduct}
          sellableOptions={sellableOptions}
          products={products}
          commercialRules={commercialRules}
          saving={saving}
          onSubmit={handleSave}
          onCancel={() => {
            setFormOpen(false);
            setEditingProduct(null);
          }}
        />
      ) : null}

      {products.length === 0 ? (
        <EmptyStateCard
          icon={<Package className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
          title={t("adminStudio.products.emptyTitle")}
          description={t("adminStudio.products.emptyDescription")}
        />
      ) : (
        <section aria-label={t("adminStudio.products.listTitle")} className="space-y-3">
          <h2 className="text-block font-semibold text-[var(--admin-text)]">
            {t("adminStudio.products.listTitle")}
          </h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {products.map((product) => (
              <article
                key={product.id}
                className="space-y-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-block font-semibold text-[var(--admin-text)]">
                    {labelFor({ labelPt: product.titlePt, labelIt: product.titleIt })}
                  </h3>
                  <span className="shrink-0 rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-meta text-[var(--admin-accent)]">
                    {product.status === "PUBLISHED"
                      ? t("adminStudio.coursesLifecycle.statusActive")
                      : product.status === "DRAFT"
                        ? t("adminStudio.coursesLifecycle.statusPaused")
                        : t("adminStudio.coursesLifecycle.statusArchived")}
                  </span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-meta">
                  <dt className="text-[var(--admin-text-muted)]">
                    {t("adminStudio.products.sellableTypeLabel")}
                  </dt>
                  <dd className="text-[var(--admin-text)]">{sellableLabel(product)}</dd>
                  <dt className="text-[var(--admin-text-muted)]">{t("adminStudio.table.format")}</dt>
                  <dd className="text-[var(--admin-text)]">
                    {t(`adminStudio.enums.productType.${product.productType}` as never)}
                  </dd>
                  <dt className="text-[var(--admin-text-muted)]">{t("adminStudio.priceBrlLabel")}</dt>
                  <dd className="text-[var(--admin-text)]">{formatBrlCents(product.priceCents)}</dd>
                  <dt className="text-[var(--admin-text-muted)]">
                    {t("adminStudio.coursesLifecycle.maxInstallmentsLabel")}
                  </dt>
                  <dd className="text-[var(--admin-text)]">{`${product.maxInstallments}x`}</dd>
                  <dt className="text-[var(--admin-text-muted)]">
                    {t("adminStudio.coursesLifecycle.creditsGrantedLabel")}
                  </dt>
                  <dd className="text-[var(--admin-text)]">{product.creditsGranted}</dd>
                </dl>
                <div>
                  <AdminActionButton
                    type="button"
                    variant="outline"
                    icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
                    label={t("adminStudio.editCta")}
                    tooltip={`${t("adminStudio.editCta")}: ${labelFor({ labelPt: product.titlePt, labelIt: product.titleIt })}`}
                    onClick={() => {
                      setEditingProduct(product);
                      setFormOpen(true);
                    }}
                  />
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
