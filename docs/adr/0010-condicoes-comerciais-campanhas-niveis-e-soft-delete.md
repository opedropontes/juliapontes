# ADR-0010 — Regras Comerciais Reutilizáveis, Campanhas de Oferta, Níveis CEFR Multiselect e Soft Delete Global

- **Status:** Aceita (Fase 9 — Issues `#10` e `#26`)
- **Data:** 2026-12-26

## Contexto

Ao evoluir o Estúdio Administrativo para uso diário da professora Júlia Pontes, identificamos três melhorias estruturais essenciais para escalabilidade comercial, precisão pedagógica e integridade de relatórios temporais:

1. Desacoplar condições de pagamento/parcelamento do cadastro individual de cada curso;
2. Permitir campanhas promocionais com vigência automática que sobreponham regras e interajam de forma segura com cupons;
3. Padronizar os níveis dos cursos como multiselect CEFR (`A1`–`C2` + "Todos os níveis") e converter todas as exclusões de conteúdo/comercial/agenda para **soft delete** (`deleted_at`) com Lixeira e restauração.

## Decisão

### 1. Regras Comerciais Reutilizáveis (`commercial_rules`)
- Cada regra controla:
  - **Meios de pagamento aceitos:** subconjunto não vazio de `PIX`, `CREDIT_CARD` e `BOLETO`;
  - **Parcelamento máximo no cartão:** inteiro de `1` a `12`;
  - **Parcela mínima:** inteiro em centavos BRL (`min_installment_cents >= 0`);
  - **Desconto à vista no Pix:** percentual inteiro `0` a `50` (`pix_discount_pct`);
  - **Regra Padrão global (`is_default`):** índice parcial único (`WHERE is_default = true AND deleted_at IS NULL`) garante no máximo 1 regra padrão ativa.
- **Vínculo 1:N (`products.commercial_rule_id`):** cada curso/produto pode vincular uma regra específica ou herdar automaticamente a Regra Padrão global (`commercial_rule_id IS NULL`). Alterações na regra refletem imediatamente em todos os itens vinculados, sem alterar pedidos já fechados (`orders` armazena snapshot imutável dos valores finais).
- A periodicidade (`ONE_TIME` vs `MONTHLY`/`ANNUAL`) permanece vinculada ao formato do produto (ex.: Assinatura).

### 2. Campanhas de Oferta (`offer_campaigns`) e Precedência no Checkout
- Cada campanha define nome, selos bilíngues opcionais (`badge_pt`/`badge_it`), janela de vigência (`starts_at`, `ends_at`), escopo (`applicable_product_ids` = `null`/vazio para todos ou lista específica), desconto (`PERCENTAGE` ou `FIXED_CENTS`) e sobreposição opcional de Regra Comercial (`override_commercial_rule_id`).
- **Ordem determinística de cálculo no servidor (`calculateOrderPricing` em centavos inteiros):**
  1. **Regra Comercial efetiva:** sobreposição da campanha ativa → regra do produto → regra padrão global.
  2. **Campanha vs. Cupom (`coupons.stackable_with_campaign`, padrão `false`):**
     - Não acumulável: aplica automaticamente o **maior** desconto entre Campanha e Cupom;
     - Acumulável: aplica Campanha e, sobre o saldo restante, aplica o Cupom.
  3. **Desconto à vista no Pix:** aplicado sobre o valor pós-campanha/cupom quando `paymentMethod === "PIX"`.
  4. **Parcelamento efetivo:** `min(rule.maxInstallments, floor(totalCents / rule.minInstallmentCents))`, mínimo `1`.
- Todas as 3 frentes comerciais ficam centralizadas em `/admin/comercial` (**Condições Comerciais · Campanhas · Cupons · Alunos · Pedidos · Mensagens**).

### 3. Níveis CEFR Multiselect nos Cursos (`products.cefr_levels_json`)
- Armazenado como `jsonb` de `CefrLevel[]` (`["A1","A2"]` ou `[]` para "Todos os níveis"), mantendo `products.level` sincronizado para retrocompatibilidade.
- Interface unificada via componente compartilhado `CefrMultiSelect` (reutilizado em Cursos e Materiais de Apoio).

### 4. Soft Delete Global (`deleted_at`) + Lixeira e Restauração
- Adicionada coluna `deleted_at timestamptz` em todas as entidades de negócio, conteúdo, ensino, comercial e agenda: `products`, `blog_posts`, `support_materials`, `free_resources`, `media_assets`, `question_bank_items`, `assessments`, `disciplines`, `categories`, `tags`, `commercial_rules`, `offer_campaigns`, `coupons`, `availability_rules` e `availability_blocks`.
- **Preservação de histórico:**
  - Cursos excluídos preservam acesso e certificados de alunos já matriculados, pedidos e relatórios temporais, bloqueando apenas novas vendas.
  - Arquivos de mídia excluídos preservam o objeto no Cloudflare R2 para possibilitar restauração e não quebrar histórico.
- **Reutilização segura de slugs/códigos:** na exclusão lógica, slugs e códigos únicos recebem sufixo `--del-<8chars>` (`__DEL_<8CHARS>` em cupons); na restauração, o sufixo é removido automaticamente se o original estiver livre (ou recebe `-restaurado-<4chars>` caso já reutilizado).
- **Exceções de segurança e LGPD:** chaves revogadas em `integration_secrets`, tokens efêmeros de autenticação/rate-limit e anonimização LGPD em `users` (`anonymized_at`) seguem exclusão/anonimização definitiva conforme políticas de segurança e privacidade.

## Alternativas Consideradas

Não há alternativas registradas na versão original desta ADR (Fase 9 — Issues `#10` e `#26`).

## Consequências
- **Positivas:** zero perda de dados para relatórios temporais, gestão centralizada de condições de pagamento/campanhas sem editar curso a curso, restauração segura via Lixeira e UX unificada para a professora Júlia.
- **Atenção:** todas as queries de leitura pública e listagens ativas devem filtrar `isNull(table.deletedAt)` explicitamente.
