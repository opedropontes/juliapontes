"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AdminActionButton,
  AdminActionLink,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  buildPagedListUrl,
  ConfirmInlineAction,
  EmptyStateCard,
  handleBrlDecimalKeyDown,
  handleIntegerKeyDown,
  sanitizeBrlDecimalInput,
  sanitizeIntegerInput,
  SegmentedControl,
  useAdminPagedList,
  useAdminToast,
  useDebouncedValue,
} from "@/components/admin/ui";
import {
  CreditCard,
  Mail,
  Pencil,
  Percent,
  Plus,
  Power,
  Receipt,
  Tag,
  Users,
} from "lucide-react";
import type {
  AdminCommercialRuleRecord,
  AdminContactMessageRecord,
  AdminCouponRecord,
  AdminOfferCampaignRecord,
  AdminOrderSummary,
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminStudentRecord,
} from "@/domain/admin/types";
import {
  formatBrlCents,
  formatCentsForBrlInput,
  parseBrlReaisToCents,
} from "@/domain/billing/pricing";
import type { CouponDiscountType, PaymentMethod } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface AdminCommercialClientProps {
  readonly locale: SupportedLocale;
  readonly initialCommercialRules?: readonly AdminCommercialRuleRecord[];
  readonly initialCampaigns?: readonly AdminOfferCampaignRecord[];
  readonly initialCoupons: readonly AdminCouponRecord[];
  readonly initialStudentsPage: AdminPagedResult<AdminStudentRecord>;
  readonly initialOrdersPage: AdminPagedResult<AdminOrderSummary>;
  readonly initialContactsPage: AdminPagedResult<AdminContactMessageRecord>;
  readonly products: readonly AdminProductCourseSummary[];
}

type CommercialTab = "rules" | "campaigns" | "coupons" | "students" | "orders" | "contacts";

const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = ["PIX", "CREDIT_CARD", "BOLETO"];

function toDatetimeLocalValue(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultCampaignWindow(): { readonly startsAt: string; readonly endsAt: string } {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    startsAt: toDatetimeLocalValue(now),
    endsAt: toDatetimeLocalValue(in7Days),
  };
}

export function AdminCommercialClient({
  locale,
  initialCommercialRules = [],
  initialCampaigns = [],
  initialCoupons,
  initialStudentsPage,
  initialOrdersPage,
  initialContactsPage,
  products,
}: AdminCommercialClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const [tab, setTab] = useState<CommercialTab>("rules");
  const [renderNowMs] = useState(() => Date.now());

  // Commercial rules state
  const [rules, setRules] = useState<readonly AdminCommercialRuleRecord[]>(initialCommercialRules);
  const [ruleSearch, setRuleSearch] = useState("");
  const [showTrashRules, setShowTrashRules] = useState(false);
  const [loadingTrashRules, setLoadingTrashRules] = useState(false);
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState("");
  const [ruleDescription, setRuleDescription] = useState("");
  const [ruleMethods, setRuleMethods] = useState<PaymentMethod[]>(["PIX", "CREDIT_CARD", "BOLETO"]);
  const [ruleMaxInstallments, setRuleMaxInstallments] = useState("6");
  const [ruleMinInstallmentReais, setRuleMinInstallmentReais] = useState("30,00");
  const [rulePixDiscountPct, setRulePixDiscountPct] = useState("5");
  const [ruleIsDefault, setRuleIsDefault] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [ruleErrors, setRuleErrors] = useState<{
    readonly name?: string;
    readonly methods?: string;
    readonly minInstallment?: string;
    readonly pixDiscount?: string;
  }>({});

  // Offer campaigns state
  const [campaigns, setCampaigns] = useState<readonly AdminOfferCampaignRecord[]>(initialCampaigns);
  const [campaignSearch, setCampaignSearch] = useState("");
  const [showTrashCampaigns, setShowTrashCampaigns] = useState(false);
  const [loadingTrashCampaigns, setLoadingTrashCampaigns] = useState(false);
  const [showCampaignForm, setShowCampaignForm] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [campName, setCampName] = useState("");
  const [campBadgePt, setCampBadgePt] = useState("");
  const [campBadgeIt, setCampBadgeIt] = useState("");
  const [campDiscountType, setCampDiscountType] = useState<CouponDiscountType>("PERCENTAGE");
  const [campDiscountValue, setCampDiscountValue] = useState("15");
  const [campStartsAt, setCampStartsAt] = useState(() => defaultCampaignWindow().startsAt);
  const [campEndsAt, setCampEndsAt] = useState(() => defaultCampaignWindow().endsAt);
  const [campScopeAll, setCampScopeAll] = useState(true);
  const [campProductIds, setCampProductIds] = useState<string[]>([]);
  const [campOverrideRuleId, setCampOverrideRuleId] = useState("");
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [busyCampaignId, setBusyCampaignId] = useState<string | null>(null);
  const [campErrors, setCampErrors] = useState<{
    readonly name?: string;
    readonly value?: string;
    readonly dates?: string;
    readonly products?: string;
  }>({});

  // Coupons state
  const [coupons, setCoupons] = useState<readonly AdminCouponRecord[]>(initialCoupons);
  const [showTrashCoupons, setShowTrashCoupons] = useState(false);
  const [loadingTrashCoupons, setLoadingTrashCoupons] = useState(false);
  const [busyCouponId, setBusyCouponId] = useState<string | null>(null);
  const [couponSearch, setCouponSearch] = useState("");
  const [couponPage, setCouponPage] = useState(1);
  const [couponPageSize, setCouponPageSize] = useState(10);

  // Listagens paginadas no servidor (alunos, pedidos e mensagens): filtros rodam no SQL.
  const [searchStudents, setSearchStudents] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [studentPageSize, setStudentPageSize] = useState(initialStudentsPage.pageSize);
  const studentsQuery = useDebouncedValue(searchStudents.trim(), 250);
  const studentsUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/students", {
        locale,
        q: studentsQuery,
        page: studentPage,
        pageSize: studentPageSize,
      }),
    [locale, studentsQuery, studentPage, studentPageSize],
  );
  const studentsList = useAdminPagedList(initialStudentsPage, studentsUrl);

  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(initialOrdersPage.pageSize);
  const ordersQuery = useDebouncedValue(orderSearch.trim(), 250);
  const ordersUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/orders", {
        q: ordersQuery,
        status: orderStatusFilter,
        page: orderPage,
        pageSize: orderPageSize,
      }),
    [ordersQuery, orderStatusFilter, orderPage, orderPageSize],
  );
  const ordersList = useAdminPagedList(initialOrdersPage, ordersUrl);

  const [contactSearch, setContactSearch] = useState("");
  const [contactPage, setContactPage] = useState(1);
  const [contactPageSize, setContactPageSize] = useState(initialContactsPage.pageSize);
  const contactsQuery = useDebouncedValue(contactSearch.trim(), 250);
  const contactsUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/contacts", {
        q: contactsQuery,
        page: contactPage,
        pageSize: contactPageSize,
      }),
    [contactsQuery, contactPage, contactPageSize],
  );
  const contactsList = useAdminPagedList(initialContactsPage, contactsUrl);

  // Coupon form (collapsible + create/edit)
  const [showCouponForm, setShowCouponForm] = useState(false);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("PERCENTAGE");
  const [discountValue, setDiscountValue] = useState("10");
  const [maxUses, setMaxUses] = useState("");
  const [stackableWithCampaign, setStackableWithCampaign] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [couponErrors, setCouponErrors] = useState<{
    readonly code?: string;
    readonly value?: string;
    readonly maxUses?: string;
  }>({});

  // Manual enrollment form (collapsible)
  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [enrollUserId, setEnrollUserId] = useState(initialStudentsPage.items[0]?.id ?? "");
  const [enrollProductId, setEnrollProductId] = useState(products[0]?.id ?? "");
  const [enrollCredits, setEnrollCredits] = useState("0");
  const [enrollStudentSearch, setEnrollStudentSearch] = useState("");
  const enrollStudentQuery = useDebouncedValue(enrollStudentSearch.trim(), 250);
  const [enrollStudentOptions, setEnrollStudentOptions] = useState<readonly AdminStudentRecord[]>(
    initialStudentsPage.items,
  );
  const [enrollStudentsFetchedQuery, setEnrollStudentsFetchedQuery] = useState<string | null>(null);
  const enrollStudentsLoading =
    showEnrollForm && enrollStudentsFetchedQuery !== enrollStudentQuery;

  useEffect(() => {
    if (!showEnrollForm) return;
    const controller = new AbortController();
    fetch(
      buildPagedListUrl("/api/admin/students", {
        locale,
        q: enrollStudentQuery,
        page: 1,
        pageSize: 20,
      }),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as AdminPagedResult<AdminStudentRecord>;
        if (!Array.isArray(payload.items)) throw new Error("Contrato de paginação inválido");
        setEnrollStudentOptions(payload.items);
        setEnrollUserId((current) =>
          payload.items.some((s) => s.id === current) ? current : (payload.items[0]?.id ?? ""),
        );
        setEnrollStudentsFetchedQuery(enrollStudentQuery);
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setEnrollStudentOptions([]);
        setEnrollStudentsFetchedQuery(enrollStudentQuery);
      });
    return () => controller.abort();
  }, [showEnrollForm, enrollStudentQuery, locale]);

  const activeRulesForSelect = useMemo(
    () => rules.filter((r) => !r.deletedAt && r.isActive),
    [rules],
  );

  const editingRuleIsDefault = useMemo(
    () => Boolean(editingRuleId && rules.some((r) => r.id === editingRuleId && r.isDefault)),
    [editingRuleId, rules],
  );

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  function paymentMethodLabel(method: PaymentMethod): string {
    switch (method) {
      case "PIX":
        return t("billing.methodPix");
      case "CREDIT_CARD":
        return t("billing.methodCard");
      case "BOLETO":
        return t("billing.methodBoleto");
    }
  }

  // ---------- Commercial Rules API ----------
  async function refreshRules(includeDeleted = showTrashRules) {
    const res = await fetch(
      includeDeleted ? "/api/admin/commercial-rules?includeDeleted=1" : "/api/admin/commercial-rules",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        readonly rules?: readonly AdminCommercialRuleRecord[];
      };
      setRules(data.rules ?? []);
    }
  }

  async function handleToggleRulesTrash() {
    const next = !showTrashRules;
    setLoadingTrashRules(true);
    try {
      if (next) setShowRuleForm(false);
      await refreshRules(next);
      setShowTrashRules(next);
    } finally {
      setLoadingTrashRules(false);
    }
  }

  function openNewRuleForm() {
    setEditingRuleId(null);
    setRuleName("");
    setRuleDescription("");
    setRuleMethods(["PIX", "CREDIT_CARD", "BOLETO"]);
    setRuleMaxInstallments("6");
    setRuleMinInstallmentReais("30,00");
    setRulePixDiscountPct("5");
    setRuleIsDefault(false);
    setRuleErrors({});
    setShowRuleForm(true);
  }

  function openEditRuleForm(rule: AdminCommercialRuleRecord) {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleDescription(rule.description ?? "");
    setRuleMethods([...rule.acceptedPaymentMethods]);
    setRuleMaxInstallments(String(rule.maxInstallments));
    setRuleMinInstallmentReais(formatCentsForBrlInput(rule.minInstallmentCents));
    setRulePixDiscountPct(String(rule.pixDiscountPct));
    setRuleIsDefault(rule.isDefault);
    setRuleErrors({});
    setShowRuleForm(true);
  }

  function toggleRuleMethod(method: PaymentMethod) {
    setRuleMethods((prev) => {
      const next = prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method];
      if (next.length > 0 && ruleErrors.methods) {
        setRuleErrors((e) => ({ ...e, methods: undefined }));
      }
      return next;
    });
  }

  async function handleSaveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = ruleName.trim();
    const minInstallmentCents = parseBrlReaisToCents(ruleMinInstallmentReais);
    const pixPctRaw = rulePixDiscountPct.trim() || "0";
    const pixPct = /^\d+$/u.test(pixPctRaw) ? Number.parseInt(pixPctRaw, 10) : NaN;

    const nextErrors: {
      name?: string;
      methods?: string;
      minInstallment?: string;
      pixDiscount?: string;
    } = {};

    if (trimmedName.length < 2) nextErrors.name = t("adminStudio.commercialRules.nameInvalid");
    if (ruleMethods.length === 0) nextErrors.methods = t("adminStudio.commercialRules.methodsRequired");
    if (minInstallmentCents === null || minInstallmentCents < 100 || minInstallmentCents > 500_000) {
      nextErrors.minInstallment = t("adminStudio.commercialRules.minInstallmentInvalid");
    }
    if (!Number.isInteger(pixPct) || pixPct < 0 || pixPct > 50) {
      nextErrors.pixDiscount = t("adminStudio.commercialRules.pixDiscountInvalid");
    }

    if (nextErrors.name || nextErrors.methods || nextErrors.minInstallment || nextErrors.pixDiscount) {
      setRuleErrors(nextErrors);
      return;
    }

    setRuleErrors({});
    setSavingRule(true);
    try {
      const url = editingRuleId
        ? `/api/admin/commercial-rules/${editingRuleId}`
        : "/api/admin/commercial-rules";
      const res = await fetch(url, {
        method: editingRuleId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingRuleId ? { id: editingRuleId } : {}),
          name: trimmedName,
          description: ruleDescription.trim() || null,
          acceptedPaymentMethods: ruleMethods,
          maxInstallments: Number.parseInt(ruleMaxInstallments, 10) || 1,
          minInstallmentCents,
          pixDiscountPct: pixPct,
          isDefault: ruleIsDefault,
          isActive: true,
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshRules(showTrashRules);
      setShowRuleForm(false);
      setEditingRuleId(null);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingRule(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    setBusyRuleId(ruleId);
    try {
      const res = await fetch(`/api/admin/commercial-rules/${ruleId}`, { method: "DELETE" });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshRules(showTrashRules);
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleRestoreRule(ruleId: string) {
    setBusyRuleId(ruleId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "COMMERCIAL_RULE", id: ruleId }),
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: t("errors.generic") });
        return;
      }
      await refreshRules(showTrashRules);
      pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
    } finally {
      setBusyRuleId(null);
    }
  }

  // ---------- Offer Campaigns API ----------
  async function refreshCampaigns(includeDeleted = showTrashCampaigns) {
    const res = await fetch(
      includeDeleted ? "/api/admin/campaigns?includeDeleted=1" : "/api/admin/campaigns",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        readonly campaigns?: readonly AdminOfferCampaignRecord[];
      };
      setCampaigns(data.campaigns ?? []);
    }
  }

  async function handleToggleCampaignsTrash() {
    const next = !showTrashCampaigns;
    setLoadingTrashCampaigns(true);
    try {
      if (next) setShowCampaignForm(false);
      await refreshCampaigns(next);
      setShowTrashCampaigns(next);
    } finally {
      setLoadingTrashCampaigns(false);
    }
  }

  function openNewCampaignForm() {
    const win = defaultCampaignWindow();
    setEditingCampaignId(null);
    setCampName("");
    setCampBadgePt("");
    setCampBadgeIt("");
    setCampDiscountType("PERCENTAGE");
    setCampDiscountValue("15");
    setCampStartsAt(win.startsAt);
    setCampEndsAt(win.endsAt);
    setCampScopeAll(true);
    setCampProductIds([]);
    setCampOverrideRuleId("");
    setCampErrors({});
    setShowCampaignForm(true);
  }

  function openEditCampaignForm(camp: AdminOfferCampaignRecord) {
    setEditingCampaignId(camp.id);
    setCampName(camp.name);
    setCampBadgePt(camp.badgePt ?? "");
    setCampBadgeIt(camp.badgeIt ?? "");
    setCampDiscountType(camp.discountType);
    setCampDiscountValue(
      camp.discountType === "PERCENTAGE"
        ? String(camp.discountValue)
        : formatCentsForBrlInput(camp.discountValue),
    );
    setCampStartsAt(toDatetimeLocalValue(camp.startsAt));
    setCampEndsAt(toDatetimeLocalValue(camp.endsAt));
    setCampScopeAll(!camp.applicableProductIds || camp.applicableProductIds.length === 0);
    setCampProductIds(camp.applicableProductIds ? [...camp.applicableProductIds] : []);
    setCampOverrideRuleId(camp.overrideCommercialRuleId ?? "");
    setCampErrors({});
    setShowCampaignForm(true);
  }

  function parseCampaignDiscountValue(): number | null {
    if (campDiscountType === "PERCENTAGE") {
      const trimmed = campDiscountValue.trim();
      if (!/^\d+$/u.test(trimmed)) return null;
      const pct = Number.parseInt(trimmed, 10);
      return pct >= 1 && pct <= 95 ? pct : null;
    }
    const cents = parseBrlReaisToCents(campDiscountValue);
    if (cents === null || cents < 100 || cents > 500_000) return null;
    return cents;
  }

  async function handleSaveCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = campName.trim();
    const parsedDiscount = parseCampaignDiscountValue();
    const startsDate = campStartsAt ? new Date(campStartsAt) : null;
    const endsDate = campEndsAt ? new Date(campEndsAt) : null;

    const nextErrors: { name?: string; value?: string; dates?: string; products?: string } = {};
    if (trimmedName.length < 2) nextErrors.name = t("adminStudio.campaigns.nameInvalid");
    if (parsedDiscount === null) {
      nextErrors.value =
        campDiscountType === "PERCENTAGE"
          ? t("adminStudio.campaigns.percentInvalid")
          : t("adminStudio.campaigns.fixedInvalid");
    }
    if (
      !startsDate ||
      !endsDate ||
      Number.isNaN(startsDate.getTime()) ||
      Number.isNaN(endsDate.getTime()) ||
      endsDate <= startsDate
    ) {
      nextErrors.dates = t("adminStudio.campaigns.datesInvalid");
    }
    if (!campScopeAll && campProductIds.length === 0) {
      nextErrors.products = t("adminStudio.campaigns.productsRequired");
    }

    if (nextErrors.name || nextErrors.value || nextErrors.dates || nextErrors.products) {
      setCampErrors(nextErrors);
      return;
    }

    setCampErrors({});
    setSavingCampaign(true);
    try {
      const url = editingCampaignId
        ? `/api/admin/campaigns/${editingCampaignId}`
        : "/api/admin/campaigns";
      const res = await fetch(url, {
        method: editingCampaignId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingCampaignId ? { id: editingCampaignId } : {}),
          name: trimmedName,
          badgePt: campBadgePt.trim() || null,
          badgeIt: campBadgeIt.trim() || null,
          discountType: campDiscountType,
          discountValue: parsedDiscount,
          overrideCommercialRuleId: campOverrideRuleId || null,
          applicableProductIds: campScopeAll ? null : campProductIds,
          startsAt: startsDate!.toISOString(),
          endsAt: endsDate!.toISOString(),
          isActive: true,
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshCampaigns(showTrashCampaigns);
      setShowCampaignForm(false);
      setEditingCampaignId(null);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleToggleCampaignActive(campaignId: string, isActive: boolean) {
    setBusyCampaignId(campaignId);
    try {
      const res = await fetch(`/api/admin/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        await refreshCampaigns(showTrashCampaigns);
        pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCampaignId(null);
    }
  }

  async function handleDeleteCampaign(campaignId: string) {
    setBusyCampaignId(campaignId);
    try {
      const res = await fetch(`/api/admin/campaigns/${campaignId}`, { method: "DELETE" });
      if (res.ok) {
        await refreshCampaigns(showTrashCampaigns);
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCampaignId(null);
    }
  }

  async function handleRestoreCampaign(campaignId: string) {
    setBusyCampaignId(campaignId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "OFFER_CAMPAIGN", id: campaignId }),
      });
      if (res.ok) {
        await refreshCampaigns(showTrashCampaigns);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCampaignId(null);
    }
  }

  function campaignStatusInfo(camp: AdminOfferCampaignRecord): {
    readonly label: string;
    readonly badgeClass: string;
  } {
    if (camp.deletedAt) {
      return {
        label: t("adminStudio.trash.deletedBadge"),
        badgeClass: "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]",
      };
    }
    if (!camp.isActive) {
      return {
        label: t("adminStudio.campaigns.statusPaused"),
        badgeClass: "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]",
      };
    }
    const now = renderNowMs;
    const starts = new Date(camp.startsAt).getTime();
    const ends = new Date(camp.endsAt).getTime();
    if (now < starts) {
      return {
        label: t("adminStudio.campaigns.statusScheduled"),
        badgeClass: "bg-[var(--color-info-bg)] text-[var(--color-brand-accent)]",
      };
    }
    if (now > ends) {
      return {
        label: t("adminStudio.campaigns.statusEnded"),
        badgeClass: "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]",
      };
    }
    return {
      label: t("adminStudio.campaigns.statusRunning"),
      badgeClass: "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]",
    };
  }

  // ---------- Coupons & Students API ----------
  async function refreshCommercial(includeDeletedCoupons = showTrashCoupons) {
    const res = await fetch(
      `/api/admin/coupons?includeDeleted=${includeDeletedCoupons ? "1" : "0"}`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly coupons?: readonly AdminCouponRecord[] };
      setCoupons(data.coupons ?? []);
    }
    studentsList.reload();
  }

  async function handleToggleCouponsTrash() {
    const next = !showTrashCoupons;
    setLoadingTrashCoupons(true);
    try {
      if (next) setShowCouponForm(false);
      await refreshCommercial(next);
      setShowTrashCoupons(next);
      setCouponPage(1);
    } finally {
      setLoadingTrashCoupons(false);
    }
  }

  function openNewCouponForm() {
    setEditingCouponId(null);
    setCode("");
    setDiscountType("PERCENTAGE");
    setDiscountValue("10");
    setMaxUses("");
    setStackableWithCampaign(false);
    setCouponErrors({});
    setShowCouponForm(true);
  }

  function openEditCouponForm(c: AdminCouponRecord) {
    setEditingCouponId(c.id);
    setCode(c.code);
    setDiscountType(c.discountType);
    setDiscountValue(
      c.discountType === "PERCENTAGE"
        ? String(c.discountValue)
        : formatCentsForBrlInput(c.discountValue),
    );
    setMaxUses(c.maxUses !== null ? String(c.maxUses) : "");
    setStackableWithCampaign(c.stackableWithCampaign);
    setCouponErrors({});
    setShowCouponForm(true);
  }

  function parseCouponDiscountValue(): number | null {
    if (discountType === "PERCENTAGE") {
      const trimmed = discountValue.trim();
      if (!/^\d+$/u.test(trimmed)) return null;
      const pct = Number.parseInt(trimmed, 10);
      return pct >= 1 && pct <= 100 ? pct : null;
    }
    const cents = parseBrlReaisToCents(discountValue);
    if (cents === null || cents < 1 || cents > 500_000) return null;
    return cents;
  }

  async function handleCreateCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = code.trim().toUpperCase();
    const parsedDiscountValue = parseCouponDiscountValue();
    const maxUsesTrimmed = maxUses.trim();
    const parsedMaxUses = maxUsesTrimmed
      ? /^\d+$/u.test(maxUsesTrimmed)
        ? Number.parseInt(maxUsesTrimmed, 10)
        : NaN
      : null;

    const nextErrors: { code?: string; value?: string; maxUses?: string } = {};
    if (
      normalizedCode.length < 3 ||
      normalizedCode.length > 32 ||
      !/^[A-Z0-9_-]+$/u.test(normalizedCode)
    ) {
      nextErrors.code = t("adminStudio.couponCodeInvalid");
    }
    if (parsedDiscountValue === null) {
      nextErrors.value =
        discountType === "PERCENTAGE"
          ? t("adminStudio.couponPercentInvalid")
          : t("adminStudio.couponFixedInvalid");
    }
    if (
      parsedMaxUses !== null &&
      (!Number.isInteger(parsedMaxUses) || parsedMaxUses < 1 || parsedMaxUses > 100_000)
    ) {
      nextErrors.maxUses = t("adminStudio.couponMaxUsesInvalid");
    }

    if (nextErrors.code || nextErrors.value || nextErrors.maxUses) {
      setCouponErrors(nextErrors);
      const firstId = nextErrors.code
        ? "coupon-code"
        : nextErrors.value
          ? "coupon-value"
          : "coupon-max";
      document.getElementById(firstId)?.focus();
      return;
    }

    setCouponErrors({});
    setSavingCoupon(true);
    try {
      const url = editingCouponId ? `/api/admin/coupons/${editingCouponId}` : "/api/admin/coupons";
      const res = await fetch(url, {
        method: editingCouponId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizedCode,
          discountType,
          discountValue: parsedDiscountValue,
          stackableWithCampaign,
          ...(parsedMaxUses !== null ? { maxUses: parsedMaxUses } : {}),
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshCommercial(showTrashCoupons);
      setEditingCouponId(null);
      setCode("");
      setDiscountType("PERCENTAGE");
      setDiscountValue("10");
      setMaxUses("");
      setStackableWithCampaign(false);
      setCouponErrors({});
      setShowCouponForm(false);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingCoupon(false);
    }
  }

  async function handleToggleCoupon(couponId: string, isActive: boolean) {
    setBusyCouponId(couponId);
    try {
      const res = await fetch(`/api/admin/coupons/${couponId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        await refreshCommercial(showTrashCoupons);
        pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCouponId(null);
    }
  }

  async function handleDeleteCoupon(couponId: string) {
    setBusyCouponId(couponId);
    try {
      const res = await fetch(`/api/admin/coupons/${couponId}`, { method: "DELETE" });
      if (res.ok) {
        await refreshCommercial(showTrashCoupons);
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCouponId(null);
    }
  }

  async function handleRestoreCoupon(couponId: string) {
    setBusyCouponId(couponId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "COUPON", id: couponId }),
      });
      if (res.ok) {
        await refreshCommercial(showTrashCoupons);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCouponId(null);
    }
  }

  async function handleManualEnroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollUserId || !enrollProductId) return;
    const res = await fetch("/api/admin/enrollments/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: enrollUserId,
        productId: enrollProductId,
        grantCredits: Number(enrollCredits) || 0,
      }),
    });
    const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
    if (!res.ok) {
      pushToast({
        tone: "error",
        title: translateKey(data.error?.messageKey ?? "errors.generic"),
      });
      return;
    }
    await refreshCommercial(showTrashCoupons);
    setEnrollCredits("0");
    setShowEnrollForm(false);
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleRevokeEntitlement(entitlementId: string) {
    const res = await fetch(`/api/admin/enrollments/${entitlementId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "REVOKED" }),
    });
    if (res.ok) {
      await refreshCommercial(showTrashCoupons);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  // ---------- Filtered Lists ----------
  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    return rules.filter((r) => {
      if (showTrashRules ? !r.deletedAt : Boolean(r.deletedAt)) return false;
      if (q && !`${r.name} ${r.description ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rules, ruleSearch, showTrashRules]);

  const filteredCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (showTrashCampaigns ? !c.deletedAt : Boolean(c.deletedAt)) return false;
      if (q && !`${c.name} ${c.badgePt ?? ""} ${c.badgeIt ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [campaigns, campaignSearch, showTrashCampaigns]);

  const visibleStudents = studentsList.data.items;
  const filteredOrders = ordersList.data.items;
  const filteredContacts = contactsList.data.items;

  const filteredCoupons = useMemo(() => {
    const q = couponSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (showTrashCoupons ? !c.deletedAt : Boolean(c.deletedAt)) return false;
      if (q && !c.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [coupons, couponSearch, showTrashCoupons]);

  const pagedCoupons = useMemo(() => {
    const safe = Math.min(couponPage, Math.max(1, Math.ceil(filteredCoupons.length / couponPageSize)));
    return filteredCoupons.slice((safe - 1) * couponPageSize, safe * couponPageSize);
  }, [filteredCoupons, couponPage, couponPageSize]);

  function roleLabel(role: string): string {
    switch (role) {
      case "ADMIN":
        return t("adminStudio.enums.userRole.ADMIN");
      case "SUPPORT_EDITOR":
        return t("adminStudio.enums.userRole.SUPPORT_EDITOR");
      case "STUDENT":
        return t("adminStudio.enums.userRole.STUDENT");
      default:
        return role;
    }
  }

  function entitlementStatusLabel(status: string): string {
    switch (status) {
      case "ACTIVE":
        return t("adminStudio.enums.entitlementStatus.ACTIVE");
      case "REVOKED":
        return t("adminStudio.enums.entitlementStatus.REVOKED");
      case "EXPIRED":
        return t("adminStudio.enums.entitlementStatus.EXPIRED");
      default:
        return status;
    }
  }

  function orderStatusLabel(status: string): string {
    switch (status) {
      case "PAID":
        return t("adminStudio.enums.orderStatus.PAID");
      case "PENDING":
        return t("adminStudio.enums.orderStatus.PENDING");
      case "FAILED":
        return t("adminStudio.enums.orderStatus.FAILED");
      case "REFUNDED":
        return t("adminStudio.enums.orderStatus.REFUNDED");
      case "CHARGEBACK":
        return t("adminStudio.enums.orderStatus.CHARGEBACK");
      case "CANCELED":
        return t("adminStudio.enums.orderStatus.CANCELED");
      default:
        return status;
    }
  }

  const formatShortDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "America/Sao_Paulo",
    }).format(new Date(iso));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<CommercialTab>
          label={t("adminStudio.commercialTitle")}
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "rules",
              label: t("adminStudio.commercialRules.tabLabel"),
              badge: rules.filter((r) => !r.deletedAt).length,
            },
            {
              value: "campaigns",
              label: t("adminStudio.campaigns.tabLabel"),
              badge: campaigns.filter((c) => !c.deletedAt).length,
            },
            {
              value: "coupons",
              label: t("adminStudio.tabCoupons"),
              badge: coupons.filter((c) => !c.deletedAt).length,
            },
            {
              value: "students",
              label: t("adminStudio.tabStudents"),
              badge: studentsList.data.total,
            },
            { value: "orders", label: t("adminStudio.tabOrders"), badge: ordersList.data.total },
            {
              value: "contacts",
              label: t("adminStudio.tabContacts"),
              badge: contactsList.data.total,
            },
          ]}
        />
      </div>

      {/* CONDIÇÕES COMERCIAIS */}
      {tab === "rules" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={ruleSearch}
            onSearchChange={setRuleSearch}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredRules.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashRules}
                  loading={loadingTrashRules}
                  onToggle={() => void handleToggleRulesTrash()}
                />
                {!showTrashRules && (!showRuleForm || editingRuleId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.commercialRules.newCta")}
                    tooltip={t("adminStudio.commercialRules.newCta")}
                    variant="primary"
                    onClick={openNewRuleForm}
                  />
                ) : null}
              </div>
            }
          />

          {showRuleForm ? (
            <AdminInlineFormPanel
              noValidate
              title={
                editingRuleId
                  ? t("adminStudio.commercialRules.editTitle")
                  : t("adminStudio.commercialRules.newCta")
              }
              onSubmit={(e) => void handleSaveRule(e)}
              onCancel={() => {
                setShowRuleForm(false);
                setEditingRuleId(null);
                setRuleErrors({});
              }}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingRule}
            >
              <div className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-name" className="text-xs font-medium">
                      {t("adminStudio.commercialRules.nameLabel")}
                    </label>
                    <input
                      id="rule-name"
                      type="text"
                      required
                      aria-invalid={Boolean(ruleErrors.name)}
                      aria-describedby={ruleErrors.name ? "rule-name-error" : undefined}
                      value={ruleName}
                      onChange={(e) => {
                        setRuleName(e.target.value);
                        if (ruleErrors.name) setRuleErrors((p) => ({ ...p, name: undefined }));
                      }}
                      className="jp-input"
                    />
                    {ruleErrors.name ? (
                      <p id="rule-name-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {ruleErrors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-description" className="text-xs font-medium">
                      {t("adminStudio.commercialRules.descriptionLabel")}
                    </label>
                    <input
                      id="rule-description"
                      type="text"
                      value={ruleDescription}
                      onChange={(e) => setRuleDescription(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                </div>

                <fieldset className="flex flex-col gap-2">
                  <legend className="text-xs font-medium text-[var(--admin-text)]">
                    {t("adminStudio.commercialRules.methodsLabel")}
                  </legend>
                  <div className="flex flex-wrap gap-3">
                    {ALL_PAYMENT_METHODS.map((method) => (
                      <label
                        key={method}
                        className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 px-3 py-2 text-xs font-medium text-[var(--admin-text)]"
                      >
                        <input
                          type="checkbox"
                          checked={ruleMethods.includes(method)}
                          onChange={() => toggleRuleMethod(method)}
                          className="h-4 w-4 accent-[var(--admin-accent)]"
                        />
                        <span>{paymentMethodLabel(method)}</span>
                      </label>
                    ))}
                  </div>
                  {ruleErrors.methods ? (
                    <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                      {ruleErrors.methods}
                    </p>
                  ) : null}
                </fieldset>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-max-installments" className="text-xs font-medium">
                      {t("adminStudio.commercialRules.maxInstallmentsLabel")}
                    </label>
                    <select
                      id="rule-max-installments"
                      value={ruleMaxInstallments}
                      onChange={(e) => setRuleMaxInstallments(e.target.value)}
                      className="jp-input tabular-nums"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                        <option key={n} value={String(n)}>
                          {n}x
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-min-installment" className="text-xs font-medium">
                      {t("adminStudio.commercialRules.minInstallmentLabel")}
                    </label>
                    <div className="relative flex items-center">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 text-xs font-semibold text-[var(--admin-text-muted)]"
                      >
                        R$
                      </span>
                      <input
                        id="rule-min-installment"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={Boolean(ruleErrors.minInstallment)}
                        value={ruleMinInstallmentReais}
                        onKeyDown={handleBrlDecimalKeyDown}
                        onChange={(e) => {
                          setRuleMinInstallmentReais(sanitizeBrlDecimalInput(e.target.value));
                          if (ruleErrors.minInstallment) {
                            setRuleErrors((p) => ({ ...p, minInstallment: undefined }));
                          }
                        }}
                        onBlur={() => {
                          const cents = parseBrlReaisToCents(ruleMinInstallmentReais);
                          if (cents !== null && cents >= 100) {
                            setRuleMinInstallmentReais(formatCentsForBrlInput(cents));
                          }
                        }}
                        className="jp-input pl-10 tabular-nums"
                      />
                    </div>
                    {ruleErrors.minInstallment ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {ruleErrors.minInstallment}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-pix-discount" className="text-xs font-medium">
                      {t("adminStudio.commercialRules.pixDiscountLabel")}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="rule-pix-discount"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-invalid={Boolean(ruleErrors.pixDiscount)}
                        value={rulePixDiscountPct}
                        onKeyDown={handleIntegerKeyDown}
                        onChange={(e) => {
                          setRulePixDiscountPct(sanitizeIntegerInput(e.target.value));
                          if (ruleErrors.pixDiscount) {
                            setRuleErrors((p) => ({ ...p, pixDiscount: undefined }));
                          }
                        }}
                        className="jp-input pr-8 tabular-nums"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-3 text-xs font-semibold text-[var(--admin-text-muted)]"
                      >
                        %
                      </span>
                    </div>
                    {ruleErrors.pixDiscount ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {ruleErrors.pixDiscount}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="border-t border-[var(--admin-border)] pt-3">
                  <label
                    className={`flex items-center gap-2 text-xs text-[var(--admin-text)] ${
                      editingRuleIsDefault ? "cursor-not-allowed" : "cursor-pointer"
                    }`}
                  >
                    <input
                      id="rule-is-default"
                      type="checkbox"
                      checked={ruleIsDefault}
                      disabled={editingRuleIsDefault}
                      aria-describedby={editingRuleIsDefault ? "rule-is-default-hint" : undefined}
                      onChange={(e) => setRuleIsDefault(e.target.checked)}
                      className="h-4 w-4 accent-[var(--admin-accent)] disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <span>{t("adminStudio.commercialRules.isDefaultLabel")}</span>
                  </label>
                  {editingRuleIsDefault ? (
                    <p
                      id="rule-is-default-hint"
                      className="mt-1 text-xs text-[var(--admin-text-muted)]"
                    >
                      {t("adminStudio.commercialRules.isDefaultLockedHint")}
                    </p>
                  ) : null}
                </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredRules.length === 0 ? (
            <EmptyStateCard
              icon={<CreditCard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.commercialRules.emptyTitle")
              }
              description={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.commercialRules.emptyBody")
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {filteredRules.map((rule) => {
                const isDeleted = Boolean(rule.deletedAt);
                const isBusy = busyRuleId === rule.id;
                return (
                  <article
                    key={rule.id}
                    className="flex flex-col justify-between gap-4 p-5 xl:flex-row xl:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={rule.name}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={isDeleted || isBusy}
                            onClick={() => openEditRuleForm(rule)}
                          />
                        </h3>
                        {rule.isDefault && !isDeleted ? (
                          <span className="rounded-full bg-[var(--admin-positive-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--admin-positive)]">
                            {t("adminStudio.commercialRules.defaultBadge")}
                          </span>
                        ) : null}
                        {isDeleted ? (
                          <span className="rounded-full bg-[var(--admin-alert-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--admin-alert)]">
                            {t("adminStudio.trash.deletedBadge")}
                          </span>
                        ) : null}
                      </div>
                      {rule.description ? (
                        <p className="text-xs text-[var(--admin-text-muted)]">{rule.description}</p>
                      ) : null}
                      <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-secondary)] tabular-nums">
                        <span>
                          {rule.acceptedPaymentMethods.map((m) => paymentMethodLabel(m)).join(" · ")}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t("adminStudio.commercialRules.installmentsSummary", {
                            max: rule.maxInstallments,
                            min: formatBrlCents(rule.minInstallmentCents, locale),
                          })}
                        </span>
                        {rule.pixDiscountPct > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[var(--admin-positive)]">
                              {t("adminStudio.commercialRules.pixSummary", {
                                pct: rule.pixDiscountPct,
                              })}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>
                          {t("adminStudio.commercialRules.linkedProductsCount", {
                            count: rule.linkedProductsCount,
                          })}
                        </span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isDeleted ? (
                        <AdminRestoreButton
                          itemLabel={rule.name}
                          loading={isBusy}
                          onRestore={() => void handleRestoreRule(rule.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("adminStudio.editCta")}
                            tooltip={`${t("adminStudio.editCta")}: ${rule.name}`}
                            disabled={isBusy}
                            onClick={() => openEditRuleForm(rule)}
                          />
                          {!rule.isDefault ? (
                            <ConfirmInlineAction
                              triggerLabel={t("adminStudio.deleteCta")}
                              triggerSrSuffix={rule.name}
                              confirmMessage={t("adminStudio.commercialRules.confirmDeleteMessage")}
                              confirmLabel={t("adminStudio.confirmDeleteCta")}
                              cancelLabel={t("adminStudio.cancelCta")}
                              loading={isBusy}
                              onConfirm={() => handleDeleteRule(rule.id)}
                            />
                          ) : null}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* CAMPANHAS DE OFERTA */}
      {tab === "campaigns" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={campaignSearch}
            onSearchChange={setCampaignSearch}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredCampaigns.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashCampaigns}
                  loading={loadingTrashCampaigns}
                  onToggle={() => void handleToggleCampaignsTrash()}
                />
                {!showTrashCampaigns && (!showCampaignForm || editingCampaignId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.campaigns.newCta")}
                    tooltip={t("adminStudio.campaigns.newCta")}
                    variant="primary"
                    onClick={openNewCampaignForm}
                  />
                ) : null}
              </div>
            }
          />

          {showCampaignForm ? (
            <AdminInlineFormPanel
              noValidate
              title={
                editingCampaignId
                  ? t("adminStudio.campaigns.editTitle")
                  : t("adminStudio.campaigns.newCta")
              }
              onSubmit={(e) => void handleSaveCampaign(e)}
              onCancel={() => {
                setShowCampaignForm(false);
                setEditingCampaignId(null);
                setCampErrors({});
              }}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingCampaign}
            >
              <div className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-name" className="text-xs font-medium">
                      {t("adminStudio.campaigns.nameLabel")}
                    </label>
                    <input
                      id="camp-name"
                      type="text"
                      required
                      aria-invalid={Boolean(campErrors.name)}
                      value={campName}
                      onChange={(e) => {
                        setCampName(e.target.value);
                        if (campErrors.name) setCampErrors((p) => ({ ...p, name: undefined }));
                      }}
                      className="jp-input"
                    />
                    {campErrors.name ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {campErrors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-badge-pt" className="text-xs font-medium">
                      {t("adminStudio.campaigns.badgePtLabel")}
                    </label>
                    <input
                      id="camp-badge-pt"
                      type="text"
                      placeholder={t("adminStudio.campaigns.badgePlaceholderPt")}
                      value={campBadgePt}
                      onChange={(e) => setCampBadgePt(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-badge-it" className="text-xs font-medium">
                      {t("adminStudio.campaigns.badgeItLabel")}
                    </label>
                    <input
                      id="camp-badge-it"
                      type="text"
                      placeholder={t("adminStudio.campaigns.badgePlaceholderIt")}
                      value={campBadgeIt}
                      onChange={(e) => setCampBadgeIt(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-discount-type" className="text-xs font-medium">
                      {t("adminStudio.couponTypeLabel")}
                    </label>
                    <select
                      id="camp-discount-type"
                      value={campDiscountType}
                      onChange={(e) => {
                        const next = e.target.value as CouponDiscountType;
                        setCampDiscountType(next);
                        setCampErrors((p) => ({ ...p, value: undefined }));
                        setCampDiscountValue(next === "PERCENTAGE" ? "15" : "50,00");
                      }}
                      className="jp-input"
                    >
                      <option value="PERCENTAGE">{t("adminStudio.couponTypePercent")}</option>
                      <option value="FIXED_CENTS">{t("adminStudio.couponTypeFixed")}</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-discount-value" className="text-xs font-medium">
                      {campDiscountType === "PERCENTAGE"
                        ? t("adminStudio.couponValuePercentLabel")
                        : t("adminStudio.couponValueFixedLabel")}
                    </label>
                    <div className="relative flex items-center">
                      {campDiscountType === "FIXED_CENTS" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 text-xs font-semibold text-[var(--admin-text-muted)]"
                        >
                          R$
                        </span>
                      ) : null}
                      <input
                        id="camp-discount-value"
                        type="text"
                        inputMode={campDiscountType === "PERCENTAGE" ? "numeric" : "decimal"}
                        aria-invalid={Boolean(campErrors.value)}
                        value={campDiscountValue}
                        onKeyDown={
                          campDiscountType === "PERCENTAGE"
                            ? handleIntegerKeyDown
                            : handleBrlDecimalKeyDown
                        }
                        onChange={(e) => {
                          const clean =
                            campDiscountType === "PERCENTAGE"
                              ? sanitizeIntegerInput(e.target.value)
                              : sanitizeBrlDecimalInput(e.target.value);
                          setCampDiscountValue(clean);
                          if (campErrors.value) setCampErrors((p) => ({ ...p, value: undefined }));
                        }}
                        onBlur={() => {
                          const parsed = parseCampaignDiscountValue();
                          if (parsed !== null && campDiscountType === "FIXED_CENTS") {
                            setCampDiscountValue(formatCentsForBrlInput(parsed));
                          }
                        }}
                        className={`jp-input tabular-nums ${campDiscountType === "FIXED_CENTS" ? "pl-10" : "pr-8"}`}
                      />
                      {campDiscountType === "PERCENTAGE" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 text-xs font-semibold text-[var(--admin-text-muted)]"
                        >
                          %
                        </span>
                      ) : null}
                    </div>
                    {campErrors.value ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {campErrors.value}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-starts-at" className="text-xs font-medium">
                      {t("adminStudio.campaigns.startsAtLabel")}
                    </label>
                    <input
                      id="camp-starts-at"
                      type="datetime-local"
                      value={campStartsAt}
                      onChange={(e) => {
                        setCampStartsAt(e.target.value);
                        if (campErrors.dates) setCampErrors((p) => ({ ...p, dates: undefined }));
                      }}
                      className="jp-input tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-ends-at" className="text-xs font-medium">
                      {t("adminStudio.campaigns.endsAtLabel")}
                    </label>
                    <input
                      id="camp-ends-at"
                      type="datetime-local"
                      value={campEndsAt}
                      onChange={(e) => {
                        setCampEndsAt(e.target.value);
                        if (campErrors.dates) setCampErrors((p) => ({ ...p, dates: undefined }));
                      }}
                      className="jp-input tabular-nums"
                    />
                  </div>
                </div>
                {campErrors.dates ? (
                  <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                    {campErrors.dates}
                  </p>
                ) : null}

                <div className="grid grid-cols-1 gap-4 border-t border-[var(--admin-border)] pt-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[var(--admin-text)]">
                      {t("adminStudio.campaigns.scopeLabel")}
                    </p>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="camp-scope"
                          checked={campScopeAll}
                          onChange={() => {
                            setCampScopeAll(true);
                            setCampErrors((p) => ({ ...p, products: undefined }));
                          }}
                          className="h-4 w-4 accent-[var(--admin-accent)]"
                        />
                        <span>{t("adminStudio.campaigns.scopeAll")}</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="camp-scope"
                          checked={!campScopeAll}
                          onChange={() => setCampScopeAll(false)}
                          className="h-4 w-4 accent-[var(--admin-accent)]"
                        />
                        <span>{t("adminStudio.campaigns.scopeSelected")}</span>
                      </label>
                    </div>
                    {!campScopeAll ? (
                      <div className="flex max-h-36 flex-col gap-1.5 overflow-y-auto rounded-[8px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-2.5 text-xs">
                        {products.map((prod) => (
                          <label key={prod.id} className="flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={campProductIds.includes(prod.id)}
                              onChange={(e) => {
                                setCampProductIds((prev) =>
                                  e.target.checked
                                    ? [...prev, prod.id]
                                    : prev.filter((id) => id !== prod.id),
                                );
                                if (campErrors.products) {
                                  setCampErrors((p) => ({ ...p, products: undefined }));
                                }
                              }}
                              className="h-3.5 w-3.5 accent-[var(--admin-accent)]"
                            />
                            <span className="truncate">{prod.titlePt}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}
                    {campErrors.products ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {campErrors.products}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-override-rule" className="text-xs font-medium">
                      {t("adminStudio.campaigns.overrideRuleLabel")}
                    </label>
                    <select
                      id="camp-override-rule"
                      value={campOverrideRuleId}
                      onChange={(e) => setCampOverrideRuleId(e.target.value)}
                      className="jp-input"
                    >
                      <option value="">{t("adminStudio.campaigns.keepProductRuleOption")}</option>
                      {activeRulesForSelect.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-[var(--admin-text-muted)]">
                      {t("adminStudio.campaigns.overrideRuleHint")}
                    </span>
                  </div>
                </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredCampaigns.length === 0 ? (
            <EmptyStateCard
              icon={<Percent className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashCampaigns
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.campaigns.emptyTitle")
              }
              description={
                showTrashCampaigns
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.campaigns.emptyBody")
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {filteredCampaigns.map((camp) => {
                const isDeleted = Boolean(camp.deletedAt);
                const isBusy = busyCampaignId === camp.id;
                const statusInfo = campaignStatusInfo(camp);
                const overrideRule = camp.overrideCommercialRuleId
                  ? rules.find((r) => r.id === camp.overrideCommercialRuleId)?.name ?? null
                  : null;
                return (
                  <article
                    key={camp.id}
                    className="flex flex-col justify-between gap-4 p-5 xl:flex-row xl:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={camp.name}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={isDeleted || isBusy}
                            onClick={() => openEditCampaignForm(camp)}
                          />
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                        {camp.badgePt ? (
                          <span className="rounded-full bg-[var(--admin-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--admin-accent)]">
                            {camp.badgePt}
                          </span>
                        ) : null}
                      </div>
                      <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-secondary)] tabular-nums">
                        <span className="font-semibold text-[var(--admin-positive)]">
                          −
                          {camp.discountType === "PERCENTAGE"
                            ? `${camp.discountValue}%`
                            : formatBrlCents(camp.discountValue, locale)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatShortDate(camp.startsAt)} → {formatShortDate(camp.endsAt)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {!camp.applicableProductIds || camp.applicableProductIds.length === 0
                            ? t("adminStudio.campaigns.scopeAll")
                            : t("adminStudio.campaigns.scopeCount", {
                                count: camp.applicableProductIds.length,
                              })}
                        </span>
                        {overrideRule ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{overrideRule}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isDeleted ? (
                        <AdminRestoreButton
                          itemLabel={camp.name}
                          loading={isBusy}
                          onRestore={() => void handleRestoreCampaign(camp.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("adminStudio.editCta")}
                            tooltip={`${t("adminStudio.editCta")}: ${camp.name}`}
                            disabled={isBusy}
                            onClick={() => openEditCampaignForm(camp)}
                          />
                          <AdminActionButton
                            icon={<Power className="h-3.5 w-3.5" />}
                            label={
                              camp.isActive
                                ? t("adminStudio.toggleDeactivateCta")
                                : t("adminStudio.toggleActivateCta")
                            }
                            tooltip={
                              camp.isActive
                                ? `${t("adminStudio.toggleDeactivateCta")}: ${camp.name}`
                                : `${t("adminStudio.toggleActivateCta")}: ${camp.name}`
                            }
                            disabled={isBusy}
                            onClick={() => void handleToggleCampaignActive(camp.id, !camp.isActive)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("adminStudio.deleteCta")}
                            triggerSrSuffix={camp.name}
                            confirmMessage={t("adminStudio.confirmDeleteTitle")}
                            confirmLabel={t("adminStudio.confirmDeleteCta")}
                            cancelLabel={t("adminStudio.cancelCta")}
                            loading={isBusy}
                            onConfirm={() => handleDeleteCampaign(camp.id)}
                          />
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* CUPONS */}
      {tab === "coupons" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={couponSearch}
            onSearchChange={(val) => {
              setCouponSearch(val);
              setCouponPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredCoupons.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashCoupons}
                  loading={loadingTrashCoupons}
                  onToggle={() => void handleToggleCouponsTrash()}
                />
                {!showTrashCoupons && (!showCouponForm || editingCouponId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.toggleNewCouponCta")}
                    tooltip={t("adminStudio.toggleNewCouponCta")}
                    variant="primary"
                    onClick={openNewCouponForm}
                  />
                ) : null}
              </div>
            }
          />

          {showCouponForm ? (
            <AdminInlineFormPanel
              noValidate
              title={
                editingCouponId
                  ? t("adminStudio.editCouponTitle")
                  : t("adminStudio.toggleNewCouponCta")
              }
              onSubmit={(e) => void handleCreateCoupon(e)}
              onCancel={() => {
                setCouponErrors({});
                setEditingCouponId(null);
                setShowCouponForm(false);
              }}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={editingCouponId ? t("adminStudio.saveCta") : t("adminStudio.createCouponCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingCoupon}
            >
              <div className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-code" className="text-xs font-medium">
                      {t("adminStudio.couponCodeLabel")}
                    </label>
                    <input
                      id="coupon-code"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      required
                      aria-invalid={Boolean(couponErrors.code)}
                      aria-describedby={couponErrors.code ? "coupon-code-error" : undefined}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        if (couponErrors.code) setCouponErrors((prev) => ({ ...prev, code: undefined }));
                      }}
                      className="jp-input"
                    />
                    {couponErrors.code ? (
                      <p id="coupon-code-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {couponErrors.code}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-type" className="text-xs font-medium">
                      {t("adminStudio.couponTypeLabel")}
                    </label>
                    <select
                      id="coupon-type"
                      value={discountType}
                      onChange={(e) => {
                        const nextType = e.target.value as CouponDiscountType;
                        setDiscountType(nextType);
                        setCouponErrors((prev) => ({ ...prev, value: undefined }));
                        if (nextType === "FIXED_CENTS") {
                          const pct = /^\d+$/u.test(discountValue.trim())
                            ? Number.parseInt(discountValue.trim(), 10)
                            : 25;
                          const reais = pct >= 1 && pct <= 5000 ? pct : 25;
                          setDiscountValue(formatCentsForBrlInput(reais * 100));
                        } else {
                          const cents = parseBrlReaisToCents(discountValue);
                          const whole = cents !== null ? Math.trunc(cents / 100) : 10;
                          setDiscountValue(String(whole >= 1 && whole <= 100 ? whole : 10));
                        }
                      }}
                      className="jp-input"
                    >
                      <option value="PERCENTAGE">{t("adminStudio.couponTypePercent")}</option>
                      <option value="FIXED_CENTS">{t("adminStudio.couponTypeFixed")}</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-value" className="text-xs font-medium">
                      {discountType === "PERCENTAGE"
                        ? t("adminStudio.couponValuePercentLabel")
                        : t("adminStudio.couponValueFixedLabel")}
                    </label>
                    <div className="relative flex items-center">
                      {discountType === "FIXED_CENTS" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 text-xs font-semibold text-[var(--admin-text-muted)]"
                        >
                          R$
                        </span>
                      ) : null}
                      <input
                        id="coupon-value"
                        type="text"
                        inputMode={discountType === "PERCENTAGE" ? "numeric" : "decimal"}
                        autoComplete="off"
                        spellCheck={false}
                        required
                        placeholder={discountType === "PERCENTAGE" ? "10" : "25,00"}
                        aria-invalid={Boolean(couponErrors.value)}
                        aria-describedby={couponErrors.value ? "coupon-value-error" : undefined}
                        value={discountValue}
                        onKeyDown={
                          discountType === "PERCENTAGE"
                            ? handleIntegerKeyDown
                            : handleBrlDecimalKeyDown
                        }
                        onChange={(e) => {
                          const clean =
                            discountType === "PERCENTAGE"
                              ? sanitizeIntegerInput(e.target.value)
                              : sanitizeBrlDecimalInput(e.target.value);
                          setDiscountValue(clean);
                          if (couponErrors.value) setCouponErrors((prev) => ({ ...prev, value: undefined }));
                        }}
                        onBlur={() => {
                          if (!discountValue.trim()) return;
                          const parsed = parseCouponDiscountValue();
                          if (parsed === null) {
                            setCouponErrors((prev) => ({
                              ...prev,
                              value:
                                discountType === "PERCENTAGE"
                                  ? t("adminStudio.couponPercentInvalid")
                                  : t("adminStudio.couponFixedInvalid"),
                            }));
                          } else {
                            if (discountType === "FIXED_CENTS") {
                              setDiscountValue(formatCentsForBrlInput(parsed));
                            }
                            setCouponErrors((prev) => ({ ...prev, value: undefined }));
                          }
                        }}
                        className={`jp-input tabular-nums ${discountType === "FIXED_CENTS" ? "pl-10" : "pr-8"}`}
                      />
                      {discountType === "PERCENTAGE" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 text-xs font-semibold text-[var(--admin-text-muted)]"
                        >
                          %
                        </span>
                      ) : null}
                    </div>
                    {couponErrors.value ? (
                      <p id="coupon-value-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {couponErrors.value}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-max" className="text-xs font-medium">
                      {t("adminStudio.couponMaxUsesLabel")}
                    </label>
                    <input
                      id="coupon-max"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      aria-invalid={Boolean(couponErrors.maxUses)}
                      aria-describedby={couponErrors.maxUses ? "coupon-max-error" : undefined}
                      value={maxUses}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => {
                        setMaxUses(sanitizeIntegerInput(e.target.value));
                        if (couponErrors.maxUses) {
                          setCouponErrors((prev) => ({ ...prev, maxUses: undefined }));
                        }
                      }}
                      className="jp-input tabular-nums"
                    />
                    {couponErrors.maxUses ? (
                      <p id="coupon-max-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {couponErrors.maxUses}
                      </p>
                    ) : null}
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2 border-t border-[var(--admin-border)] pt-3 text-xs text-[var(--admin-text)]">
                  <input
                    id="coupon-stackable"
                    type="checkbox"
                    checked={stackableWithCampaign}
                    onChange={(e) => setStackableWithCampaign(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--admin-accent)]"
                  />
                  <span>
                    <span className="font-medium">{t("adminStudio.couponStackableLabel")}</span>
                    <span className="block text-[11px] text-[var(--admin-text-muted)]">
                      {t("adminStudio.couponStackableHint")}
                    </span>
                  </span>
                </label>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredCoupons.length === 0 ? (
            <EmptyStateCard
              icon={<Tag className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashCoupons
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.emptyCoupons")
              }
              description={
                showTrashCoupons
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.commercialSubtitle")
              }
            />
          ) : (
            <>
              <div tabIndex={0} role="region" aria-label={t("adminStudio.tabCoupons")} className="jp-table-wrap rounded-none border-0">
                <table className="text-left text-xs">
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">{t("adminStudio.couponCodeLabel")}</th>
                      <th className="px-4 py-2.5 font-semibold">Desconto</th>
                      <th className="px-4 py-2.5 font-semibold">{t("adminStudio.couponCampaignRuleCol")}</th>
                      <th className="px-4 py-2.5 font-semibold">Usos</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {pagedCoupons.map((c) => {
                      const isDeleted = Boolean(c.deletedAt);
                      const isBusy = busyCouponId === c.id;
                      return (
                        <tr key={c.id}>
                          <td className="px-4 py-3 font-semibold text-[var(--color-primary)]">
                            <AdminTitleEditButton
                              label={c.code}
                              editTooltipPrefix={t("adminStudio.editCta")}
                              disabled={isDeleted || isBusy}
                              onClick={() => openEditCouponForm(c)}
                            />
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            {c.discountType === "PERCENTAGE"
                              ? `${c.discountValue}%`
                              : formatBrlCents(c.discountValue, locale)}
                          </td>
                          <td className="px-4 py-3 text-[var(--color-secondary)]">
                            {c.stackableWithCampaign
                              ? t("adminStudio.couponStackableBadge")
                              : t("adminStudio.couponBestDiscountBadge")}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">
                            {c.currentUses} / {c.maxUses ?? "∞"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                isDeleted
                                  ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                                  : c.isActive
                                    ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                                    : "bg-[var(--color-subtle)] text-[var(--color-secondary)]"
                              }`}
                            >
                              {isDeleted
                                ? t("adminStudio.trash.deletedBadge")
                                : c.isActive
                                  ? "Ativo"
                                  : "Inativo"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex flex-wrap justify-end gap-2">
                              {isDeleted ? (
                                <AdminRestoreButton
                                  itemLabel={c.code}
                                  loading={isBusy}
                                  onRestore={() => void handleRestoreCoupon(c.id)}
                                />
                              ) : (
                                <>
                                  <AdminActionButton
                                    icon={<Pencil className="h-3.5 w-3.5" />}
                                    label={t("adminStudio.editCta")}
                                    tooltip={`${t("adminStudio.editCta")}: ${c.code}`}
                                    disabled={isBusy}
                                    onClick={() => openEditCouponForm(c)}
                                  />
                                  <AdminActionButton
                                    icon={<Power className="h-3.5 w-3.5" />}
                                    label={
                                      c.isActive
                                        ? t("adminStudio.toggleDeactivateCta")
                                        : t("adminStudio.toggleActivateCta")
                                    }
                                    tooltip={
                                      c.isActive
                                        ? `${t("adminStudio.toggleDeactivateCta")}: ${c.code}`
                                        : `${t("adminStudio.toggleActivateCta")}: ${c.code}`
                                    }
                                    disabled={isBusy}
                                    onClick={() => void handleToggleCoupon(c.id, !c.isActive)}
                                  />
                                  <ConfirmInlineAction
                                    triggerLabel={t("adminStudio.deleteCta")}
                                    triggerSrSuffix={c.code}
                                    confirmMessage={t("adminStudio.confirmDeleteTitle")}
                                    confirmLabel={t("adminStudio.confirmDeleteCta")}
                                    cancelLabel={t("adminStudio.cancelCta")}
                                    loading={isBusy}
                                    onConfirm={() => handleDeleteCoupon(c.id)}
                                  />
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={filteredCoupons.length}
                page={couponPage}
                pageSize={couponPageSize}
                onPageChange={setCouponPage}
                onPageSizeChange={setCouponPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* ALUNOS E MATRÍCULAS */}
      {tab === "students" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={searchStudents}
            onSearchChange={(val) => {
              setSearchStudents(val);
              setStudentPage(1);
            }}
            searchPlaceholder={t("adminStudio.searchStudentsPlaceholder")}
            totalCount={studentsList.data.total}
            actions={
              !showEnrollForm ? (
                <AdminActionButton
                  icon={<Plus className="h-3.5 w-3.5" />}
                  label={t("adminStudio.toggleManualEnrollCta")}
                  tooltip={t("adminStudio.toggleManualEnrollCta")}
                  variant="primary"
                  onClick={() => setShowEnrollForm(true)}
                />
              ) : null
            }
          />

          {studentsList.error ? (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-alert)]"
            >
              {t("errors.generic")}
            </p>
          ) : null}

          {showEnrollForm ? (
            <AdminInlineFormPanel
              title={t("adminStudio.manualEnrollTitle")}
              onSubmit={(e) => void handleManualEnroll(e)}
              onCancel={() => setShowEnrollForm(false)}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.grantAccessCta")}
            >
              <div className="grid grid-cols-1 gap-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4 md:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="enroll-student-search" className="text-xs font-medium">
                    {t("adminStudio.searchStudentsPlaceholder")}
                  </label>
                  <input
                    id="enroll-student-search"
                    type="search"
                    value={enrollStudentSearch}
                    onChange={(e) => setEnrollStudentSearch(e.target.value)}
                    placeholder={t("adminStudio.searchStudentsPlaceholder")}
                    className="jp-input"
                  />
                  <label htmlFor="enroll-student" className="mt-1 text-xs font-medium">
                    {t("adminStudio.studentSelectLabel")}
                  </label>
                  <select
                    id="enroll-student"
                    value={enrollUserId}
                    onChange={(e) => setEnrollUserId(e.target.value)}
                    aria-busy={enrollStudentsLoading}
                    disabled={enrollStudentsLoading || enrollStudentOptions.length === 0}
                    className="jp-input"
                  >
                    {enrollStudentOptions.length === 0 ? (
                      <option value="">{t("adminStudio.emptyStudents")}</option>
                    ) : (
                      enrollStudentOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.email})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="enroll-product" className="text-xs font-medium">
                    {t("adminStudio.productSelectLabel")}
                  </label>
                  <select
                    id="enroll-product"
                    value={enrollProductId}
                    onChange={(e) => setEnrollProductId(e.target.value)}
                    className="jp-input"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titlePt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="enroll-credits" className="text-xs font-medium">
                    {t("adminStudio.extraCreditsLabel")}
                  </label>
                  <input
                    id="enroll-credits"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={enrollCredits}
                    onKeyDown={handleIntegerKeyDown}
                    onChange={(e) => setEnrollCredits(sanitizeIntegerInput(e.target.value))}
                    className="jp-input tabular-nums"
                  />
                </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {visibleStudents.length === 0 ? (
            <EmptyStateCard
              icon={<Users className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyStudents")}
              description={t("adminStudio.searchStudentsPlaceholder")}
            />
          ) : (
            <>
              <div
                tabIndex={0}
                role="region"
                aria-label={t("adminStudio.tabStudents")}
                aria-busy={studentsList.loading}
                className="jp-table-wrap rounded-none border-0"
              >
                <table className="text-left text-xs">
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Nome / E-mail</th>
                      <th className="px-4 py-2.5 font-semibold">Perfil</th>
                      <th className="px-4 py-2.5 font-semibold">Créditos 1-a-1</th>
                      <th className="px-4 py-2.5 font-semibold">Acessos ativos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {visibleStudents.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--color-primary)]">{s.name}</p>
                          <p className="text-[var(--color-secondary)]">{s.email}</p>
                        </td>
                        <td className="px-4 py-3 text-[var(--admin-text-muted)]">
                          {roleLabel(s.role)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">
                          {s.creditBalance}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-2">
                            {s.activeEntitlements.length === 0 ? (
                              <span className="text-[var(--color-secondary)]">—</span>
                            ) : (
                              s.activeEntitlements.map((e) => (
                                <div key={e.id} className="flex flex-wrap items-center gap-2">
                                  <span>
                                    {e.productTitle} ({entitlementStatusLabel(e.status)})
                                  </span>
                                  {e.status === "ACTIVE" ? (
                                    <ConfirmInlineAction
                                      triggerLabel={t("adminStudio.revokeAccessCta")}
                                      triggerSrSuffix={`${s.name} — ${e.productTitle}`}
                                      confirmMessage={t("adminStudio.confirmRevokeMessage")}
                                      confirmLabel={t("adminStudio.confirmDeleteCta")}
                                      cancelLabel={t("adminStudio.cancelCta")}
                                      onConfirm={() => handleRevokeEntitlement(e.id)}
                                      className="min-h-[36px] px-2.5 text-[11px]"
                                    />
                                  ) : null}
                                </div>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={studentsList.data.total}
                page={studentPage}
                pageSize={studentPageSize}
                onPageChange={setStudentPage}
                onPageSizeChange={setStudentPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* PEDIDOS */}
      {tab === "orders" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={orderSearch}
            onSearchChange={(val) => {
              setOrderSearch(val);
              setOrderPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={ordersList.data.total}
            filters={
              <select
                aria-label="Status"
                title="Status"
                value={orderStatusFilter}
                onChange={(e) => {
                  setOrderStatusFilter(e.target.value);
                  setOrderPage(1);
                }}
                className="jp-input jp-toolbar-select"
              >
                <option value="">{t("adminStudio.filterAll")}</option>
                <option value="PAID">{orderStatusLabel("PAID")}</option>
                <option value="PENDING">{orderStatusLabel("PENDING")}</option>
                <option value="FAILED">{orderStatusLabel("FAILED")}</option>
                <option value="REFUNDED">{orderStatusLabel("REFUNDED")}</option>
                <option value="CHARGEBACK">{orderStatusLabel("CHARGEBACK")}</option>
                <option value="CANCELED">{orderStatusLabel("CANCELED")}</option>
              </select>
            }
          />
          {ordersList.error ? (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-alert)]"
            >
              {t("errors.generic")}
            </p>
          ) : null}
          {filteredOrders.length === 0 ? (
            <EmptyStateCard
              icon={<Receipt className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyOrders")}
              description={t("adminStudio.commercialSubtitle")}
            />
          ) : (
            <>
              <div
                tabIndex={0}
                role="region"
                aria-label={t("adminStudio.tabOrders")}
                aria-busy={ordersList.loading}
                className="jp-table-wrap rounded-none border-0"
              >
                <table className="text-left text-xs">
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Aluno</th>
                      <th className="px-4 py-2.5 font-semibold">Produto</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold">Valor</th>
                      <th className="px-4 py-2.5 font-semibold">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {filteredOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--color-primary)]">{ord.studentName}</p>
                          <p className="text-[var(--color-secondary)]">{ord.studentEmail}</p>
                        </td>
                        <td className="px-4 py-3 text-[var(--color-secondary)]">{ord.productTitles}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              ord.status === "PAID"
                                ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                                : ord.status === "PENDING"
                                  ? "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                                  : "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                            }`}
                          >
                            {orderStatusLabel(ord.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">
                          {formatBrlCents(ord.totalCents, locale)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">
                          {new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
                            dateStyle: "short",
                            timeZone: "America/Sao_Paulo",
                          }).format(new Date(ord.createdAt))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={ordersList.data.total}
                page={orderPage}
                pageSize={orderPageSize}
                onPageChange={setOrderPage}
                onPageSizeChange={setOrderPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* MENSAGENS (Inbox style) */}
      {tab === "contacts" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={contactSearch}
            onSearchChange={(val) => {
              setContactSearch(val);
              setContactPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={contactsList.data.total}
          />
          {contactsList.error ? (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-xs text-[var(--admin-alert)]"
            >
              {t("errors.generic")}
            </p>
          ) : null}
          {filteredContacts.length === 0 ? (
            <EmptyStateCard
              icon={<Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyContacts")}
              description={t("adminStudio.dashboard.attentionContactsZero")}
            />
          ) : (
            <>
              <ul
                className="divide-y divide-[var(--color-hairline)]"
                aria-busy={contactsList.loading}
              >
                {filteredContacts.map((msg) => (
                  <li key={msg.id} className="flex flex-col gap-3 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--color-brand-secondary)]">
                          {msg.subject}
                        </p>
                        <h3 className="text-base font-semibold text-[var(--color-primary)]">
                          {msg.name}
                        </h3>
                        <p className="text-xs text-[var(--color-secondary)]">
                          {msg.email} · <span className="tabular-nums">{formatShortDate(msg.createdAt)}</span>
                        </p>
                      </div>
                      <AdminActionLink
                        href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Re: ${msg.subject}`)}`}
                        icon={<Mail className="h-3.5 w-3.5" />}
                        label={t("adminStudio.replyByEmailCta")}
                        tooltip={`${t("adminStudio.replyByEmailCta")}: ${msg.email}`}
                      />
                    </div>

                    <blockquote className="max-w-[70ch] whitespace-pre-wrap border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-sm leading-relaxed text-[var(--admin-text)]">
                      {msg.message}
                    </blockquote>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={contactsList.data.total}
                page={contactPage}
                pageSize={contactPageSize}
                onPageChange={setContactPage}
                onPageSizeChange={setContactPageSize}
              />
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
