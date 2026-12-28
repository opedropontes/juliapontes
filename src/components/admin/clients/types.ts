/** Opções de produto/turma para o formulário de liberação de acesso em `/admin/clientes`. */
export interface AdminClientCohortOption {
  readonly id: string;
  readonly name: string;
}

export interface AdminClientProductOption {
  readonly id: string;
  readonly title: string;
  readonly cohorts: readonly AdminClientCohortOption[];
}
