import type { SupportedLocale } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";
import type { PrerequisiteEdge } from "@/domain/teaching/prerequisite-graph";
import type {
  ContentLinkChildType,
  ContentLinkParentType,
  ContentLinkRecord,
  FormationRecord,
  ModuleRecord,
  PrerequisiteRecord,
  TeachingContentStatus,
  TeachingEntityType,
} from "@/domain/teaching/types";

/** Tradução a persistir em `formation_translations`. */
export interface FormationTranslationRepoInput {
  readonly locale: SupportedLocale;
  readonly title: string;
  readonly summary: string;
  readonly description: string;
}

/** Entrada do repositório para criar/atualizar uma Formação (`formations` + traduções). */
export interface FormationUpsertRepoInput {
  readonly id: string;
  readonly slug: string;
  readonly position: number;
  readonly translations: readonly FormationTranslationRepoInput[];
  /** Flags da Área Gratuita (Fase G, `#127`): `isFreeArea` ausente = não alterar no update. */
  readonly isFreeArea?: boolean;
  readonly freeAreaUntil?: string | null;
  readonly now: Date;
}

/** Entrada do repositório para criar/atualizar um Módulo standalone. */
export interface ModuleUpsertRepoInput {
  readonly id: string;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly slug: string | null;
  readonly status: TeachingContentStatus;
  readonly position: number;
  /** Flags da Área Gratuita (Fase G, `#127`): `isFreeArea` ausente = não alterar no update. */
  readonly isFreeArea?: boolean;
  readonly freeAreaUntil?: string | null;
  readonly now: Date;
}

/** Entrada do repositório para criar um vínculo `content_links`. */
export interface ContentLinkRepoInput {
  readonly id: string;
  readonly parentType: ContentLinkParentType;
  readonly parentId: string;
  readonly childType: ContentLinkChildType;
  readonly childId: string;
  readonly position: number;
  readonly now: Date;
}

/** Entrada do repositório para criar um pré-requisito. */
export interface PrerequisiteRepoInput {
  readonly id: string;
  readonly entityType: TeachingEntityType;
  readonly entityId: string;
  readonly prerequisiteType: TeachingEntityType;
  readonly prerequisiteId: string;
  readonly blocksAccess: boolean;
}

/**
 * Porta hexagonal de persistência do Ensino (Estúdio IA v2, M2 — `juliapontes#115`):
 * Formações (`formations` + traduções + `formation_courses`), Módulos reutilizáveis
 * (`modules` + `module_lessons` + `course_modules`), `content_links` e `prerequisites`.
 *
 * Validações de integridade que dependem de outras tabelas (pai/filho existem, curso existe,
 * ≥ 2 cursos para publicar) acontecem DENTRO da transação que escreve (defesa em profundidade).
 */
export interface TeachingRepositoryPort extends PrerequisiteGatePort {
  // ------------------------------------------------------------------ Formações
  /** Lista as Formações não excluídas (com traduções e cursos ordenados). */
  listFormations(): Promise<readonly FormationRecord[]>;
  /** Busca uma Formação por id (inclusive soft-deleted, para o service decidir 404). */
  findFormationById(id: string): Promise<FormationRecord | null>;
  /** Cria (sem `id` existente) ou atualiza uma Formação e suas traduções. */
  upsertFormation(
    input: FormationUpsertRepoInput,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>>;
  /** Soft delete da Formação (`deleted_at`). `false` quando não existe/ já excluída. */
  deleteFormation(id: string, now: Date, actorUserId: string): Promise<boolean>;
  /** Vincula um curso à Formação (idempotente; `position` ausente = fim da lista). */
  addFormationCourse(
    formationId: string,
    courseId: string,
    position: number | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>>;
  /** Desvincula um curso; Formação `PUBLISHED` não pode cair abaixo de 2 cursos. */
  removeFormationCourse(
    formationId: string,
    courseId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>>;
  /** Reordena os cursos da Formação (`courseIds` deve conter exatamente os cursos vinculados). */
  reorderFormationCourses(
    formationId: string,
    courseIds: readonly string[],
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>>;
  /** Publica a Formação (`DRAFT → PUBLISHED`) revalidando ≥ 2 cursos na transação. */
  publishFormation(
    formationId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>>;

  // ------------------------------------------------------------------- Módulos
  /** Lista os Módulos não excluídos (com aulas e cursos vinculados). */
  listModules(): Promise<readonly ModuleRecord[]>;
  /** Busca um Módulo por id (inclusive soft-deleted). */
  findModuleById(id: string): Promise<ModuleRecord | null>;
  /** Cria ou atualiza um Módulo standalone (`course_id` legado permanece `null`). */
  upsertModule(
    input: ModuleUpsertRepoInput,
    actorUserId: string,
  ): Promise<Result<ModuleRecord, AppError>>;
  /** Soft delete do Módulo (`deleted_at`). `false` quando não existe/já excluído. */
  deleteModule(id: string, now: Date, actorUserId: string): Promise<boolean>;
  /** Vincula uma aula ao Módulo (espelha em `module_items` LESSON durante a transição). */
  linkLessonToModule(
    moduleId: string,
    lessonId: string,
    position: number | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>>;
  /** Desvincula uma aula do Módulo (remove de `module_lessons` e do espelho `module_items`). */
  unlinkLessonFromModule(
    moduleId: string,
    lessonId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>>;
  /** Vincula o Módulo a um curso (`course_modules`, reutilizável em N cursos). */
  linkModuleToCourse(
    moduleId: string,
    courseId: string,
    position: number | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>>;
  /** Desvincula o Módulo de um curso. */
  unlinkModuleFromCourse(
    moduleId: string,
    courseId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>>;

  // -------------------------------------------------------------- Content links
  /** Cria o vínculo pai → filho (duplicado → `409 VALIDATION_ERROR`). */
  linkContent(
    input: ContentLinkRepoInput,
    actorUserId: string,
  ): Promise<Result<ContentLinkRecord, AppError>>;
  /** Remove o vínculo por id. `false` quando não existe. */
  unlinkContent(id: string, actorUserId: string): Promise<boolean>;
  /** Lista os vínculos de um pai, ordenados por `position`. */
  listContentLinks(
    parentType: ContentLinkParentType,
    parentId: string,
  ): Promise<readonly ContentLinkRecord[]>;

  // --------------------------------------------------------------- Pré-requisitos
  /** Lista os pré-requisitos de uma entidade. */
  listPrerequisites(
    entityType: TeachingEntityType,
    entityId: string,
  ): Promise<readonly PrerequisiteRecord[]>;
  /** Busca um pré-requisito por id. */
  findPrerequisiteById(id: string): Promise<PrerequisiteRecord | null>;
  /** Persiste o pré-requisito (duplicado → `409`, auto-referência → `422`). */
  addPrerequisite(
    input: PrerequisiteRepoInput,
    actorUserId: string,
  ): Promise<Result<PrerequisiteRecord, AppError>>;
  /** Remove o pré-requisito por id. `false` quando não existe. */
  removePrerequisite(id: string, actorUserId: string): Promise<boolean>;
  /** Todas as arestas persistidas (grafo para detecção de ciclo). */
  listAllPrerequisiteEdges(): Promise<readonly PrerequisiteEdge[]>;
  /** `true` quando a entidade existe (e não está soft-deleted, quando a tabela tem `deleted_at`). */
  entityExists(entityType: TeachingEntityType, entityId: string): Promise<boolean>;
}

/**
 * Porta do gate de acesso do aluno por pré-requisitos (`blocks_access = true`).
 * Implementada pelo repositório de Ensino e injetada em `LmsService`, `AssessmentsService`
 * e `ContentService` (dependência opcional para manter os testes existentes intactos).
 */
export interface PrerequisiteGatePort {
  /**
   * Devolve os pré-requisitos `blocks_access = true` de `(entityType, entityId)` que o
   * usuário ainda não concluiu. Lista vazia = acesso liberado.
   */
  findUnmetBlockingPrerequisites(input: {
    readonly userId: string;
    readonly entityType: TeachingEntityType;
    readonly entityId: string;
  }): Promise<readonly PrerequisiteRecord[]>;
}
