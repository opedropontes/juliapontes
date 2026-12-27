/**
 * Serializa dados para JSON-LD de forma segura em `<script type="application/ld+json">`.
 *
 * Escapa todo `<` como `\u003c`: o tokenizador HTML só encerra o bloco ao encontrar `</script`
 * (e só aceita `<!--` como abertura de estado escapado), então nenhuma string vinda de conteúdo
 * editorial consegue fechar o `<script>` ou injetar HTML. O resultado continua sendo JSON válido
 * e `JSON.parse` devolve o valor original intacto.
 *
 * @param value Valor serializável em JSON (objeto schema.org, array ou primitivo).
 * @returns String JSON com todos os `<` substituídos por `\u003c`.
 * @throws {TypeError} Quando `value` não é serializável em JSON (`undefined`, símbolo ou função); erros de ciclo/BigInt do `JSON.stringify` propagam.
 *
 * @example
 * serializeJsonLd({ headline: "</script><script>alert(1)</script>" });
 * // => '{"headline":"\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"}'
 */
export function serializeJsonLd(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) {
    throw new TypeError("serializeJsonLd: valor não serializável em JSON.");
  }
  return json.replace(/</gu, "\\u003c");
}
