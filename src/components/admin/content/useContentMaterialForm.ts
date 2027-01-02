"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { useAdminToast } from "@/components/admin/ui";
import { freeAreaFormFieldsFrom, freeAreaUpsertFields } from "@/components/admin/ui/free-area-fields";
import type { MediaAssetRecord } from "@/domain/admin/types";
import type { AccessGate, ContentDiscipline, ContentStatus } from "@/domain/content/types";
import { formatYouTubeWatchUrl, isSafeExternalResourceUrl, parseAudioEmbedUrl, parseYouTubeVideoInput } from "@/domain/media/media-embed";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { CefrLevel, SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useTranslateKey } from "@/i18n/translate-key";
import {
  CEFR_ORDER,
  SLUG_REGEX,
  formatCefrLevelsLabel,
  normalizeMaterialUiType,
  parseCefrLevelsFromRecord,
  type MaterialUiType,
  type PendingMaterialAction,
  type SupportMaterialFieldKey,
} from "./types";

export interface UseContentMaterialFormOptions {
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  readonly media: readonly MediaAssetRecord[];
  readonly setMaterials: Dispatch<SetStateAction<readonly SupportMaterialRecord[]>>;
  /** Abre o picker de mídia compartilhado; o callback recebe o asset escolhido. */
  readonly openMediaPicker: (onSelect?: (asset: MediaAssetRecord) => void) => void;
}

/**
 * Resolve a seleção múltipla de disciplinas (N-N) de um material, preservando o legado de
 * disciplina única (`disciplineId`) quando o registro ainda não tem vínculos `disciplineIds`.
 *
 * @param material Campos `disciplineId`/`disciplineIds` do registro de material.
 * @returns Lista de disciplinas selecionadas (nunca `null`).
 * @throws Nunca lança.
 * @example
 * resolveMaterialDisciplineIds({ disciplineId: discB, disciplineIds: [] }); // => [discB]
 * resolveMaterialDisciplineIds({ disciplineId: discB, disciplineIds: [discA] }); // => [discA]
 */
export function resolveMaterialDisciplineIds(material: {
  readonly disciplineId: string | null;
  readonly disciplineIds: readonly string[];
}): readonly string[] {
  if (material.disciplineIds.length > 0) return [...material.disciplineIds];
  return material.disciplineId ? [material.disciplineId] : [];
}

/**
 * Estado e ações do formulário inline de material de apoio/área gratuita de `/admin/conteudo`:
 * campos PT/IT, CEFR, classificação N-N (disciplinas múltiplas + categorias/palavras-chave),
 * mídia (biblioteca/embed/YouTube), baseline de alterações não salvas (`isMaterialDirty` +
 * `pendingMaterialAction`) e chamadas de API de salvar.
 *
 * @param options Taxonomia compartilhada + setter, mídia (leitura), setter de materiais e picker de mídia.
 * @returns Controlador com estado/setters/handlers do formulário de material.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * const materialForm = useContentMaterialForm({ taxonomy, setTaxonomy, media, setMaterials, openMediaPicker });
 * <ContentMaterialForm form={materialForm} />
 */
export function useContentMaterialForm({
  taxonomy,
  setTaxonomy,
  media,
  setMaterials,
  openMediaPicker,
}: UseContentMaterialFormOptions) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [resErrors, setResErrors] = useState<Partial<Record<SupportMaterialFieldKey, string>>>({});
  const [showResourceForm, setShowResourceForm] = useState(false);
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [resLocale, setResLocale] = useState<"pt" | "it">("pt");
  const [resDiscipline, setResDiscipline] = useState<ContentDiscipline>("ITALIAN");
  const [resDisciplineIds, setResDisciplineIds] = useState<readonly string[]>(() => {
    const first = taxonomy.disciplines[0]?.id;
    return first ? [first] : [];
  });
  const [resCefrLevels, setResCefrLevels] = useState<CefrLevel[]>(["A1", "A2"]);
  const [resType, setResType] = useState<MaterialUiType>("PDF_GUIDE");
  const [resAudioSource, setResAudioSource] = useState<"LIBRARY" | "EMBED">("LIBRARY");
  const [resIsFreeArea, setResIsFreeArea] = useState(true);
  const [resFreeAreaUntil, setResFreeAreaUntil] = useState("");
  const [resGate, setResGate] = useState<AccessGate>("PUBLIC");
  const [resStatus, setResStatus] = useState<ContentStatus>("PUBLISHED");
  const [resCategoryIds, setResCategoryIds] = useState<readonly string[]>([]);
  const [resTagIds, setResTagIds] = useState<readonly string[]>([]);
  const [resTitlePt, setResTitlePt] = useState("");
  const [resSlugPt, setResSlugPt] = useState("");
  const [resSummaryPt, setResSummaryPt] = useState("");
  const [resTitleIt, setResTitleIt] = useState("");
  const [resSlugIt, setResSlugIt] = useState("");
  const [resSummaryIt, setResSummaryIt] = useState("");
  const [resVideoUrl, setResVideoUrl] = useState("");
  const [resExternalUrl, setResExternalUrl] = useState("");
  const [resCoverImagePath, setResCoverImagePath] = useState("");
  const [resMediaAssetId, setResMediaAssetId] = useState<string | null>(null);
  const [resDurationLabel, setResDurationLabel] = useState("");
  const [savingResource, setSavingResource] = useState(false);
  const [materialBaseline, setMaterialBaseline] = useState<string>("");
  const [pendingMaterialAction, setPendingMaterialAction] = useState<PendingMaterialAction | null>(null);
  const materialFormRef = useRef<HTMLFormElement | null>(null);
  const unsavedDialogRef = useRef<HTMLDialogElement | null>(null);

  const currentMaterialSnapshot = useMemo(
    () =>
      JSON.stringify({
        resDiscipline,
        resDisciplineIds,
        resCefrLevels,
        resType,
        resAudioSource,
        resIsFreeArea,
        resFreeAreaUntil,
        resGate,
        resStatus,
        resCategoryIds,
        resTagIds,
        resTitlePt,
        resSlugPt,
        resSummaryPt,
        resTitleIt,
        resSlugIt,
        resSummaryIt,
        resVideoUrl,
        resExternalUrl,
        resCoverImagePath,
        resMediaAssetId,
        resDurationLabel,
      }),
    [
      resDiscipline,
      resDisciplineIds,
      resCefrLevels,
      resType,
      resAudioSource,
      resIsFreeArea,
      resFreeAreaUntil,
      resGate,
      resStatus,
      resCategoryIds,
      resTagIds,
      resTitlePt,
      resSlugPt,
      resSummaryPt,
      resTitleIt,
      resSlugIt,
      resSummaryIt,
      resVideoUrl,
      resExternalUrl,
      resCoverImagePath,
      resMediaAssetId,
      resDurationLabel,
    ],
  );

  const isMaterialDirty = showResourceForm && Boolean(materialBaseline) && currentMaterialSnapshot !== materialBaseline;

  useEffect(() => {
    const dialog = unsavedDialogRef.current;
    if (!dialog) return;
    if (pendingMaterialAction && !dialog.open) {
      dialog.showModal();
    } else if (!pendingMaterialAction && dialog.open) {
      dialog.close();
    }
  }, [pendingMaterialAction]);

  const detectedAudioEmbed = useMemo(
    () => (resType === "AUDIO" && resAudioSource === "EMBED" ? parseAudioEmbedUrl(resExternalUrl) : null),
    [resType, resAudioSource, resExternalUrl],
  );

  function clearResError(key: SupportMaterialFieldKey) {
    setResErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }


  function applyNewMaterialForm() {
    const defaultDiscId = taxonomy.disciplines[0]?.id ?? null;
    setEditingMaterialId(null);
    setResLocale("pt");
    setResErrors({});
    setResDiscipline("ITALIAN");
    setResDisciplineIds(defaultDiscId ? [defaultDiscId] : []);
    setResCefrLevels(["A1", "A2"]);
    setResType("PDF_GUIDE");
    setResAudioSource("LIBRARY");
    setResIsFreeArea(true);
    setResFreeAreaUntil("");
    setResGate("PUBLIC");
    setResStatus("PUBLISHED");
    setResCategoryIds([]);
    setResTagIds([]);
    setResTitlePt("");
    setResSlugPt("");
    setResSummaryPt("");
    setResTitleIt("");
    setResSlugIt("");
    setResSummaryIt("");
    setResVideoUrl("");
    setResExternalUrl("");
    setResCoverImagePath("");
    setResMediaAssetId(null);
    setResDurationLabel("");
    setMaterialBaseline(
      JSON.stringify({
        resDiscipline: "ITALIAN",
        resDisciplineIds: defaultDiscId ? [defaultDiscId] : [],
        resCefrLevels: ["A1", "A2"],
        resType: "PDF_GUIDE",
        resAudioSource: "LIBRARY",
        resIsFreeArea: true,
        resFreeAreaUntil: "",
        resGate: "PUBLIC",
        resStatus: "PUBLISHED",
        resCategoryIds: [],
        resTagIds: [],
        resTitlePt: "",
        resSlugPt: "",
        resSummaryPt: "",
        resTitleIt: "",
        resSlugIt: "",
        resSummaryIt: "",
        resVideoUrl: "",
        resExternalUrl: "",
        resCoverImagePath: "",
        resMediaAssetId: null,
        resDurationLabel: "",
      }),
    );
    setShowResourceForm(true);
    window.setTimeout(() => materialFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function applyEditMaterialForm(m: SupportMaterialRecord) {
    const cefrLevels = parseCefrLevelsFromRecord(m.cefrLevel, m.levelLabel);
    const uiType = normalizeMaterialUiType(m.resourceType);
    const audioSource: "LIBRARY" | "EMBED" = uiType === "AUDIO" && m.externalUrl ? "EMBED" : "LIBRARY";
    const videoUrl = formatYouTubeWatchUrl(m.videoExternalId);
    const titlePt = m.translations.pt?.title ?? "";
    const slugPt = m.translations.pt?.slug ?? "";
    const summaryPt = m.translations.pt?.summary ?? "";
    const titleIt = m.translations.it?.title ?? "";
    const slugIt = m.translations.it?.slug ?? "";
    const summaryIt = m.translations.it?.summary ?? "";
    const externalUrl = m.externalUrl ?? "";
    const coverPath = m.coverImagePath ?? "";
    const duration = m.durationLabel ?? "";
    const freeArea = freeAreaFormFieldsFrom(m);

    setEditingMaterialId(m.id);
    setResLocale(m.translations.pt ? "pt" : "it");
    setResErrors({});
    setResDiscipline(m.legacyDiscipline);
    setResDisciplineIds(resolveMaterialDisciplineIds(m));
    setResCefrLevels(cefrLevels);
    setResType(uiType);
    setResAudioSource(audioSource);
    setResIsFreeArea(freeArea.isFreeArea);
    setResFreeAreaUntil(freeArea.freeAreaUntil);
    setResGate(m.freeAccessGate);
    setResStatus(m.status);
    setResCategoryIds(m.categoryIds);
    setResTagIds(m.tagIds);
    setResTitlePt(titlePt);
    setResSlugPt(slugPt);
    setResSummaryPt(summaryPt);
    setResTitleIt(titleIt);
    setResSlugIt(slugIt);
    setResSummaryIt(summaryIt);
    setResVideoUrl(videoUrl);
    setResExternalUrl(externalUrl);
    setResCoverImagePath(coverPath);
    setResMediaAssetId(m.mediaAssetId);
    setResDurationLabel(duration);
    setMaterialBaseline(
      JSON.stringify({
        resDiscipline: m.legacyDiscipline,
        resDisciplineIds: resolveMaterialDisciplineIds(m),
        resCefrLevels: cefrLevels,
        resType: uiType,
        resAudioSource: audioSource,
        resIsFreeArea: freeArea.isFreeArea,
        resFreeAreaUntil: freeArea.freeAreaUntil,
        resGate: m.freeAccessGate,
        resStatus: m.status,
        resCategoryIds: m.categoryIds,
        resTagIds: m.tagIds,
        resTitlePt: titlePt,
        resSlugPt: slugPt,
        resSummaryPt: summaryPt,
        resTitleIt: titleIt,
        resSlugIt: slugIt,
        resSummaryIt: summaryIt,
        resVideoUrl: videoUrl,
        resExternalUrl: externalUrl,
        resCoverImagePath: coverPath,
        resMediaAssetId: m.mediaAssetId,
        resDurationLabel: duration,
      }),
    );
    setShowResourceForm(true);
    window.setTimeout(() => materialFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function closeMaterialFormImmediately() {
    setShowResourceForm(false);
    setEditingMaterialId(null);
    setResErrors({});
    setMaterialBaseline("");
  }

  function executePendingMaterialAction(action: PendingMaterialAction) {
    if (action.type === "new") applyNewMaterialForm();
    else if (action.type === "edit") applyEditMaterialForm(action.material);
    else closeMaterialFormImmediately();
  }

  function openNewMaterialForm() {
    if (showResourceForm && isMaterialDirty) {
      setPendingMaterialAction({ type: "new" });
      return;
    }
    applyNewMaterialForm();
  }

  function openEditMaterialForm(m: SupportMaterialRecord) {
    if (showResourceForm && editingMaterialId === m.id) {
      materialFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (showResourceForm && isMaterialDirty) {
      setPendingMaterialAction({ type: "edit", material: m });
      return;
    }
    applyEditMaterialForm(m);
  }

  function requestCloseMaterialForm() {
    if (showResourceForm && isMaterialDirty) {
      setPendingMaterialAction({ type: "close" });
      return;
    }
    closeMaterialFormImmediately();
  }

  async function persistMaterial(closeOnSuccess = true): Promise<boolean> {
    const nextResErrors: Partial<Record<SupportMaterialFieldKey, string>> = {};

    const ptStarted = Boolean(resTitlePt.trim() || resSummaryPt.trim());
    const itStarted = Boolean(resTitleIt.trim() || resSummaryIt.trim());
    const checkPt = ptStarted || (!ptStarted && !itStarted && resLocale === "pt");
    const checkIt = itStarted || (!ptStarted && !itStarted && resLocale === "it");

    const ptTitleVal = resTitlePt.trim();
    const ptSlugVal = resSlugPt.trim() || slugifyEditorialText(ptTitleVal);
    const ptSummaryVal = resSummaryPt.trim();
    const itTitleVal = resTitleIt.trim();
    const itSlugVal = resSlugIt.trim() || slugifyEditorialText(itTitleVal);
    const itSummaryVal = resSummaryIt.trim();

    if (checkPt) {
      if (ptTitleVal.length < 2) nextResErrors.resTitlePt = t("adminStudio.validation.titleRequired");
      if (ptSlugVal.length < 2 || !SLUG_REGEX.test(ptSlugVal)) {
        nextResErrors.resSlugPt = t("adminStudio.validation.slugInvalid");
      }
      if (ptSummaryVal.length < 4) nextResErrors.resSummaryPt = t("adminStudio.validation.excerptRequired");
    }
    if (checkIt) {
      if (itTitleVal.length < 2) nextResErrors.resTitleIt = t("adminStudio.validation.titleRequired");
      if (itSlugVal.length < 2 || !SLUG_REGEX.test(itSlugVal)) {
        nextResErrors.resSlugIt = t("adminStudio.validation.slugInvalid");
      }
      if (itSummaryVal.length < 4) nextResErrors.resSummaryIt = t("adminStudio.validation.excerptRequired");
    }

    let parsedVideoId: string | null = null;
    if (resType === "VIDEO_LESSON") {
      if (!resVideoUrl.trim()) {
        nextResErrors.resVideoUrl = t("adminStudio.materials.videoUrlInvalid");
      } else {
        parsedVideoId = parseYouTubeVideoInput(resVideoUrl);
        if (!parsedVideoId) {
          nextResErrors.resVideoUrl = t("adminStudio.materials.videoUrlInvalid");
        }
      }
    }

    let finalExternalUrl: string | null = null;
    if (resType === "AUDIO" && resAudioSource === "EMBED") {
      const parsedAudio = parseAudioEmbedUrl(resExternalUrl);
      if (!parsedAudio) {
        nextResErrors.resExternalUrl = t("adminStudio.materials.audioEmbedUrlInvalid");
      } else {
        finalExternalUrl = parsedAudio.canonicalUrl;
      }
    } else if (resType === "EXTERNAL_LINK") {
      if (!isSafeExternalResourceUrl(resExternalUrl)) {
        nextResErrors.resExternalUrl = t("adminStudio.materials.externalUrlInvalid");
      } else {
        finalExternalUrl = resExternalUrl.trim();
      }
    }

    const resErrKeys = Object.keys(nextResErrors) as SupportMaterialFieldKey[];
    if (resErrKeys.length > 0) {
      setResErrors(nextResErrors);
      const firstKey = resErrKeys[0]!;
      if (firstKey.endsWith("It")) setResLocale("it");
      else if (firstKey.endsWith("Pt")) setResLocale("pt");

      const idMap: Record<SupportMaterialFieldKey, string> = {
        resTitlePt: "res-title-input",
        resSlugPt: "res-slug-input",
        resSummaryPt: "res-summary-input",
        resTitleIt: "res-title-input",
        resSlugIt: "res-slug-input",
        resSummaryIt: "res-summary-input",
        resVideoUrl: "res-video-url",
        resExternalUrl: "res-external-url",
      };
      window.setTimeout(() => document.getElementById(idMap[firstKey])?.focus(), 50);
      pushToast({
        tone: "error",
        title: t("auth.errors.validationFailed"),
        description: resErrKeys
          .map((k) => {
            if (k === "resTitlePt") return `${t("adminStudio.validation.fields.title")} (PT)`;
            if (k === "resTitleIt") return `${t("adminStudio.validation.fields.title")} (IT)`;
            if (k === "resSlugPt") return `${t("adminStudio.validation.fields.slug")} (PT)`;
            if (k === "resSlugIt") return `${t("adminStudio.validation.fields.slug")} (IT)`;
            if (k === "resSummaryPt") return `${t("adminStudio.validation.fields.summary")} (PT)`;
            if (k === "resSummaryIt") return `${t("adminStudio.validation.fields.summary")} (IT)`;
            if (k === "resVideoUrl") return t("adminStudio.materials.videoUrlLabel");
            return t("adminStudio.materials.externalUrlLabel");
          })
          .join(" · "),
      });
      return false;
    }

    setResErrors({});
    setSavingResource(true);
    const orderedLevels = CEFR_ORDER.filter((l) => resCefrLevels.includes(l));
    const primaryCefr: CefrLevel = orderedLevels[0] ?? "A1";
    const formattedLevel = formatCefrLevelsLabel(orderedLevels);
    const isVideo = resType === "VIDEO_LESSON";
    const isLink = resType === "EXTERNAL_LINK";

    try {
      const url = editingMaterialId
        ? `/api/admin/materials/${editingMaterialId}`
        : "/api/admin/materials";
      const res = await fetch(url, {
        method: editingMaterialId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingMaterialId ? { id: editingMaterialId } : {}),
          disciplineId: resDisciplineIds[0] ?? null,
          disciplineIds: resDisciplineIds,
          legacyDiscipline: resDiscipline,
          cefrLevel: primaryCefr,
          levelLabel: formattedLevel,
          resourceType: resType,
          ...freeAreaUpsertFields({ isFreeArea: resIsFreeArea, freeAreaUntil: resFreeAreaUntil }),
          freeAccessGate: resGate,
          status: resStatus,
          coverImagePath: isVideo || isLink ? resCoverImagePath.trim() || null : null,
          mediaAssetId:
            resType === "PDF_GUIDE" || (resType === "AUDIO" && resAudioSource === "LIBRARY")
              ? resMediaAssetId
              : null,
          videoProvider: isVideo && parsedVideoId ? "YOUTUBE" : null,
          videoExternalId: isVideo ? parsedVideoId : null,
          externalUrl: finalExternalUrl,
          durationLabel:
            isVideo || resType === "AUDIO" ? resDurationLabel.trim() || null : null,
          categoryIds: resCategoryIds,
          tagIds: resTagIds,
          ...(checkPt
            ? {
                pt: {
                  title: ptTitleVal,
                  slug: ptSlugVal || "material-pt",
                  summary: ptSummaryVal,
                },
              }
            : {}),
          ...(checkIt
            ? {
                it: {
                  title: itTitleVal,
                  slug: itSlugVal || "materiale-it",
                  summary: itSummaryVal,
                },
              }
            : {}),
        }),
      });
      const data = (await res.json()) as {
        readonly error?: {
          readonly messageKey?: string;
          readonly details?: {
            readonly fields?: readonly { readonly path?: string; readonly code?: string }[];
          };
        };
      };
      if (!res.ok) {
        const mappedRes: Partial<Record<SupportMaterialFieldKey, string>> = {};
        for (const f of data.error?.details?.fields ?? []) {
          if (f.path === "pt.title") mappedRes.resTitlePt = t("adminStudio.validation.titleRequired");
          else if (f.path === "pt.slug") mappedRes.resSlugPt = t("adminStudio.validation.slugInvalid");
          else if (f.path === "pt.summary") mappedRes.resSummaryPt = t("adminStudio.validation.excerptRequired");
          else if (f.path === "it.title") mappedRes.resTitleIt = t("adminStudio.validation.titleRequired");
          else if (f.path === "it.slug") mappedRes.resSlugIt = t("adminStudio.validation.slugInvalid");
          else if (f.path === "it.summary") mappedRes.resSummaryIt = t("adminStudio.validation.excerptRequired");
          else if (f.path === "externalUrl") {
            mappedRes.resExternalUrl =
              resType === "AUDIO"
                ? t("adminStudio.materials.audioEmbedUrlInvalid")
                : t("adminStudio.materials.externalUrlInvalid");
          }
        }
        if (Object.keys(mappedRes).length > 0) setResErrors(mappedRes);
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return false;
      }
      const listRes = await fetch("/api/admin/materials", { cache: "no-store" });
      if (listRes.ok) {
        const listData = (await listRes.json()) as {
          readonly materials?: readonly SupportMaterialRecord[];
        };
        setMaterials(listData.materials ?? []);
      }
      setEditingMaterialId(null);
      setResErrors({});
      setMaterialBaseline("");
      setResTitlePt("");
      setResSlugPt("");
      setResSummaryPt("");
      setResTitleIt("");
      setResSlugIt("");
      setResSummaryIt("");
      setResVideoUrl("");
      setResExternalUrl("");
      setResCoverImagePath("");
      setResMediaAssetId(null);
      setResDurationLabel("");
      setResCategoryIds([]);
      setResTagIds([]);
      if (closeOnSuccess) setShowResourceForm(false);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      return true;
    } finally {
      setSavingResource(false);
    }
  }

  async function handleSaveResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistMaterial(true);
  }

  return {
    showResourceForm,
    setShowResourceForm,
    editingMaterialId,
    setEditingMaterialId,
    resLocale,
    setResLocale,
    resDiscipline,
    setResDiscipline,
    resDisciplineIds,
    setResDisciplineIds,
    resCefrLevels,
    setResCefrLevels,
    resType,
    setResType,
    resAudioSource,
    setResAudioSource,
    resIsFreeArea,
    setResIsFreeArea,
    resFreeAreaUntil,
    setResFreeAreaUntil,
    resGate,
    setResGate,
    resStatus,
    setResStatus,
    resCategoryIds,
    setResCategoryIds,
    resTagIds,
    setResTagIds,
    resTitlePt,
    setResTitlePt,
    resSlugPt,
    setResSlugPt,
    resSummaryPt,
    setResSummaryPt,
    resTitleIt,
    setResTitleIt,
    resSlugIt,
    setResSlugIt,
    resSummaryIt,
    setResSummaryIt,
    resVideoUrl,
    setResVideoUrl,
    resExternalUrl,
    setResExternalUrl,
    resCoverImagePath,
    setResCoverImagePath,
    resMediaAssetId,
    setResMediaAssetId,
    resDurationLabel,
    setResDurationLabel,
    savingResource,
    setSavingResource,
    resErrors,
    setResErrors,
    materialBaseline,
    setMaterialBaseline,
    pendingMaterialAction,
    setPendingMaterialAction,
    materialFormRef,
    unsavedDialogRef,
    currentMaterialSnapshot,
    isMaterialDirty,
    detectedAudioEmbed,
    clearResError,
    applyNewMaterialForm,
    applyEditMaterialForm,
    closeMaterialFormImmediately,
    executePendingMaterialAction,
    openNewMaterialForm,
    openEditMaterialForm,
    requestCloseMaterialForm,
    persistMaterial,
    handleSaveResource,
    taxonomy,
    setTaxonomy,
    media,
    openMediaPicker,
  };
}

export type ContentMaterialFormController = ReturnType<typeof useContentMaterialForm>;
