/**
 * Reporter estrito da suíte de integração (opedropontes/juliapontes#30).
 *
 * Problema: `tests/integration/*.test.ts` usa `describe.skipIf(!databaseUrl)`.
 * Sem banco (ou sem `DATABASE_URL`) o `vitest run` terminava com exit 0 e
 * "9/10 testes pulados" — falso-verde no CI.
 *
 * Contrato: com `CI` definido (GitHub Actions define `CI=true` automaticamente),
 * qualquer teste pulado (skip/todo) ou uma execução com zero testes executados
 * força o processo a sair com código 1. Localmente (sem `CI`) o comportamento
 * de conveniência é preservado (só emite aviso).
 */
export default class StrictSkippedReporter {
  onTestRunEnd(testModules) {
    const strict = Boolean(process.env.CI);
    const acc = { total: 0, executed: 0, skipped: [] };

    for (const testModule of testModules ?? []) {
      let testCases;
      try {
        testCases = testModule.children.allTests();
      } catch {
        continue; // módulo com erro de coleta: o próprio vitest já falha a execução
      }
      for (const testCase of testCases) {
        acc.total += 1;
        if (testCase.result().state === "skipped") {
          acc.skipped.push(testCase.fullName ?? testCase.name ?? "(sem nome)");
        } else {
          acc.executed += 1;
        }
      }
    }

    const summary = `[strict-skipped] testes=${acc.total} executados=${acc.executed} pulados=${acc.skipped.length}`;

    if (!strict) {
      if (acc.skipped.length > 0) {
        console.warn(`${summary} (CI não definido: tolerado localmente)`);
      }
      return;
    }

    if (acc.skipped.length > 0) {
      console.error(`${summary} — CI exige zero testes pulados:`);
      for (const name of acc.skipped) {
        console.error(`  - pulado: ${name}`);
      }
      process.exitCode = 1;
      return;
    }

    if (acc.executed === 0) {
      console.error(`${summary} — nenhum teste de integração foi executado (suíte vazia): falhando.`);
      process.exitCode = 1;
      return;
    }

    console.info(summary);
  }
}
