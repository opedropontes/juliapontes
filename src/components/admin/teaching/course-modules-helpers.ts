import type { ModulePanelRecord } from "./modules-helpers";

/** Módulo vinculado a um curso (`course_modules`) com a posição exibida no curso. */
export interface CourseModuleLinkEntry {
  readonly module: ModulePanelRecord;
  /** Posição do módulo no curso (`course_modules.position`). */
  readonly position: number;
}

/**
 * Posição do Módulo no curso (`course_modules.position`) ou `null` quando não há vínculo.
 *
 * @param module Módulo do catálogo.
 * @param courseId Id do curso (`courses.id`).
 * @returns A posição do vínculo ou `null`.
 * @throws Nunca lança.
 * @example
 * moduleCourseLinkPosition({ ...module, courses: [{ courseId: "c-1", position: 2, title: null }] }, "c-1"); // => 2
 */
export function moduleCourseLinkPosition(module: ModulePanelRecord, courseId: string): number | null {
  return module.courses.find((link) => link.courseId === courseId)?.position ?? null;
}

/**
 * Módulos vinculados ao curso, ordenados pela posição em `course_modules` (empate: ordem do
 * catálogo e id, para resultado determinístico).
 *
 * @param modules Catálogo completo de módulos (`GET /api/admin/modules`).
 * @param courseId Id do curso (`courses.id`).
 * @returns Entradas `{ module, position }` dos módulos que reutilizam o curso.
 * @throws Nunca lança.
 * @example
 * linkedModulesForCourse(modules, courseId).map((entry) => entry.module.titlePt); // => ["Módulo A", "Módulo B"]
 */
export function linkedModulesForCourse(
  modules: readonly ModulePanelRecord[],
  courseId: string,
): readonly CourseModuleLinkEntry[] {
  return modules
    .flatMap((module) => {
      const position = moduleCourseLinkPosition(module, courseId);
      return position === null ? [] : [{ module, position }];
    })
    .sort(
      (a, b) =>
        a.position - b.position ||
        a.module.position - b.module.position ||
        a.module.id.localeCompare(b.module.id),
    );
}

/**
 * Módulos do catálogo que ainda não estão vinculados ao curso (seletor "Vincular módulo"),
 * preservando a ordem do catálogo.
 *
 * @param modules Catálogo completo de módulos.
 * @param courseId Id do curso (`courses.id`).
 * @returns Módulos disponíveis para vínculo.
 * @throws Nunca lança.
 * @example
 * availableModulesForCourse(modules, courseId).map((m) => m.id); // => ["m-3", "m-4"]
 */
export function availableModulesForCourse(
  modules: readonly ModulePanelRecord[],
  courseId: string,
): readonly ModulePanelRecord[] {
  return modules.filter((module) => moduleCourseLinkPosition(module, courseId) === null);
}

/**
 * Aplica localmente o resultado de `PATCH /api/admin/modules/[moduleId]`
 * (`link_course`/`unlink_course`) no catálogo em memória, sem mutar os módulos não envolvidos.
 * Vincular anexa o curso ao fim da lista do curso (posição = maior posição do curso + 1) e é
 * idempotente; desvincular remove só o vínculo com o curso informado.
 *
 * @param modules Catálogo atual de módulos.
 * @param moduleId Módulo que recebeu a ação.
 * @param courseId Id do curso (`courses.id`).
 * @param linked `true` para vincular, `false` para desvincular.
 * @returns Novo catálogo (ou o mesmo array quando o módulo não existe/não há mudança).
 * @throws Nunca lança.
 * @example
 * const next = applyModuleCourseLink(modules, "m-3", courseId, true);
 * linkedModulesForCourse(next, courseId).at(-1)?.module.id; // => "m-3"
 */
export function applyModuleCourseLink(
  modules: readonly ModulePanelRecord[],
  moduleId: string,
  courseId: string,
  linked: boolean,
): readonly ModulePanelRecord[] {
  const target = modules.find((module) => module.id === moduleId);
  if (!target) return modules;

  const nextPosition =
    modules
      .flatMap((module) => module.courses)
      .filter((link) => link.courseId === courseId)
      .reduce((max, link) => Math.max(max, link.position), 0) + 1;

  return modules.map((module) => {
    if (module.id !== moduleId) return module;
    const others = module.courses.filter((link) => link.courseId !== courseId);
    if (!linked) {
      return others.length === module.courses.length ? module : { ...module, courses: others };
    }
    if (others.length !== module.courses.length) return module;
    return {
      ...module,
      courses: [...others, { courseId, position: nextPosition, title: null }],
    };
  });
}
