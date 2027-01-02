/**
 * Tipos do domínio de Ensino (Estúdio IA v2 — M2, `juliapontes#115`): Formações,
 * Módulos reutilizáveis, vínculos de conteúdo (`content_links`) e pré-requisitos.
 */
import type { SupportedLocale } from "@/domain/identity/types";

/** Mínimo de cursos para publicar uma Formação (`FormationsService.publish`). */
export const MIN_FORMATION_COURSES = 2;

/** Entidades de Ensino que podem participar de pré-requisitos (enum `teaching_entity_type`). */
export type TeachingEntityType =
  | "SUPPORT_MATERIAL"
  | "LESSON"
  | "QUESTION"
  | "ASSESSMENT"
  | "MODULE"
  | "COURSE"
  | "FORMATION";

/** Entidades-pai que podem receber materiais/avaliações via `content_links`. */
export type ContentLinkParentType = "LESSON" | "MODULE" | "COURSE" | "FORMATION";

/** Entidades-filho anexáveis a uma entidade-pai via `content_links`. */
export type ContentLinkChildType = "SUPPORT_MATERIAL" | "ASSESSMENT";

/** Status editorial das entidades de Ensino (enum `content_status`). */
export type TeachingContentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

/** Tradução de uma Formação (`formation_translations`). */
export interface FormationTranslationView {
  readonly locale: SupportedLocale;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
}

/** Curso vinculado a uma Formação (`formation_courses`). */
export interface FormationCourseLink {
  readonly courseId: string;
  readonly position: number;
  readonly title: string | null;
}

/** Formação com traduções PT/IT e cursos ordenados. */
export interface FormationRecord {
  readonly id: string;
  readonly slug: string;
  readonly status: TeachingContentStatus;
  readonly position: number;
  /** Disponível na Área Gratuita (`is_free_area` — Fase G, `#127`). */
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva) da Área Gratuita; `null` = sem prazo. */
  readonly freeAreaUntil: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt: Date | null;
  readonly translations: Readonly<Partial<Record<SupportedLocale, FormationTranslationView>>>;
  readonly courses: readonly FormationCourseLink[];
}

/** Aula vinculada a um Módulo (`module_lessons`). */
export interface ModuleLessonLink {
  readonly lessonId: string;
  readonly position: number;
  readonly title: string | null;
}

/** Curso que reutiliza um Módulo (`course_modules`). */
export interface ModuleCourseLink {
  readonly courseId: string;
  readonly position: number;
  readonly title: string | null;
}

/** Módulo reutilizável entre cursos (`modules` + `module_lessons` + `course_modules`). */
export interface ModuleRecord {
  readonly id: string;
  readonly slug: string | null;
  readonly status: TeachingContentStatus;
  readonly position: number;
  readonly titlePt: string;
  readonly titleIt: string;
  /** Disponível na Área Gratuita (`is_free_area` — Fase G, `#127`). */
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva) da Área Gratuita; `null` = sem prazo. */
  readonly freeAreaUntil: string | null;
  readonly createdAt: Date;
  readonly deletedAt: Date | null;
  readonly lessons: readonly ModuleLessonLink[];
  readonly courses: readonly ModuleCourseLink[];
}

/** Vínculo pai → filho de conteúdo (`content_links`). */
export interface ContentLinkRecord {
  readonly id: string;
  readonly parentType: ContentLinkParentType;
  readonly parentId: string;
  readonly childType: ContentLinkChildType;
  readonly childId: string;
  readonly position: number;
  readonly createdAt: Date;
}

/** Pré-requisito de uma entidade de Ensino (`prerequisites`). */
export interface PrerequisiteRecord {
  readonly id: string;
  readonly entityType: TeachingEntityType;
  readonly entityId: string;
  readonly prerequisiteType: TeachingEntityType;
  readonly prerequisiteId: string;
  readonly blocksAccess: boolean;
}

/** Entidades vinculáveis a uma Aula Ao Vivo (enum `live_class_link_type`). */
export type LiveClassLinkType = "COURSE" | "FORMATION";

/** Provedor de reunião da Aula Ao Vivo (enum `meeting_provider`). */
export type LiveClassMeetingProvider = "ZOOM" | "GOOGLE_MEET";

/** Vínculo de uma Aula Ao Vivo com Curso/Formação (`live_class_links`) com título resolvido. */
export interface LiveClassLink {
  readonly linkType: LiveClassLinkType;
  readonly linkId: string;
  readonly title: string | null;
}

/** Aula Ao Vivo (`live_classes`) com vínculos N-N (Curso/Formação) e produto avulso opcional. */
export interface LiveClassRecord {
  readonly id: string;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly descriptionPt: string;
  readonly descriptionIt: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly meetingProvider: LiveClassMeetingProvider;
  readonly meetingUrl: string | null;
  readonly maxSeats: number;
  readonly enrolledCount: number;
  readonly productId: string | null;
  readonly status: TeachingContentStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly deletedAt: Date | null;
  readonly links: readonly LiveClassLink[];
}
