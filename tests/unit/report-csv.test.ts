import { describe, expect, it } from "vitest";
import { toCsv, type ReportCsvColumn } from "@/domain/admin/report-csv";

interface Row {
  readonly name: string;
  readonly total: number;
  readonly note?: string | null;
}

const COLUMNS: readonly ReportCsvColumn<Row>[] = [
  { header: "Nome", value: (r) => r.name },
  { header: "Total (centavos)", value: (r) => r.total },
  { header: "Observação", value: (r) => r.note },
];

describe("CSV dos relatórios — escaping RFC 4180 e proteção contra injeção de fórmulas", () => {
  it("gera cabeçalho + linhas com CRLF e quebra final", () => {
    const csv = toCsv(COLUMNS, [
      { name: "Júlia", total: 19_970, note: "ok" },
      { name: "Ana", total: 0, note: null },
    ]);
    expect(csv).toBe(
      "Nome,Total (centavos),Observação\r\nJúlia,19970,ok\r\nAna,0,\r\n",
    );
  });

  it("sem linhas devolve apenas o cabeçalho", () => {
    expect(toCsv(COLUMNS, [])).toBe("Nome,Total (centavos),Observação\r\n");
  });

  it("aspas campos com vírgula, aspas ou quebra de linha (aspas duplicadas)", () => {
    const csv = toCsv(COLUMNS, [
      { name: 'Curso "Italiano", nível 1', total: 100, note: "linha 1\nlinha 2" },
    ]);
    expect(csv).toBe(
      'Nome,Total (centavos),Observação\r\n"Curso ""Italiano"", nível 1",100,"linha 1\nlinha 2"\r\n',
    );
  });

  it("neutraliza fórmulas em campos de texto (=, +, -, @, tab) prefixando com apóstrofo", () => {
    const csv = toCsv(COLUMNS, [
      { name: "=HYPERLINK(\"http://evil\")", total: -12, note: "+55 11 99999" },
      { name: "@cmd", total: 1, note: "\ttab" },
      { name: "-1+1", total: 2, note: "normal" },
    ]);
    const lines = csv.split("\r\n");
    expect(lines[1]).toBe(`"'=HYPERLINK(""http://evil"")",-12,'+55 11 99999`);
    expect(lines[2]).toBe("'@cmd,1,'\ttab");
    expect(lines[3]).toBe("'-1+1,2,normal");
  });

  it("valores numéricos negativos não recebem apóstrofo (são números, não texto)", () => {
    const columns: readonly ReportCsvColumn<{ readonly delta: number }>[] = [
      { header: "Δ%", value: (r) => r.delta },
    ];
    expect(toCsv(columns, [{ delta: -66.67 }, { delta: 0 }])).toBe(
      "Δ%\r\n-66.67\r\n0\r\n",
    );
  });

  it("escapa aspas/quebras no cabeçalho e aceita número não finito como vazio", () => {
    const columns: readonly ReportCsvColumn<{ readonly v: number }>[] = [
      { header: 'Ação "x"', value: (r) => r.v },
    ];
    const csv = toCsv(columns, [{ v: Number.NaN }, { v: Number.POSITIVE_INFINITY }, { v: 5 }]);
    expect(csv).toBe('"Ação ""x"""\r\n\r\n\r\n5\r\n');
  });
});
