# ADR-0006 — Plataforma 100% Bilíngue (`PT-BR` e `IT`)

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

A Júlia ensina **Italiano para falantes de Português** e **Português (incluindo Português como Língua Estrangeira — PLE)**, atuando também junto à comunidade do Circolo Italiano San Paolo. Foi definido que toda a plataforma deve ser **100% bilíngue (`pt` e `it`)**, com seletor de idioma em todas as rotas, SEO internacional (`hreflang`) e edição editorial flexível no painel administrativo.

## Decisão

1. **Biblioteca de i18n:** adotar **`next-intl`** (versão estável compatível com o Next.js LTS selecionado) para roteamento localizado, formatação de datas/moedas e mensagens de interface tipadas em `messages/pt.json` e `messages/it.json`.
2. **Estratégia de Rotas e SEO:**
   - Prefixos explícitos `/pt/...` e `/it/...` (com redirecionamento inteligente da raiz `/` via `Accept-Language` / cookie de preferência, padrão `pt`);
   - Emissão automática de tags `<link rel="alternate" hreflang="pt-BR" ... />`, `hreflang="it"`, `hreflang="x-default"` e **sitemap XML multilíngue** dinâmico;
   - Metadados OpenGraph e JSON-LD localizados por página/artigo/curso.
3. **Modelagem de Conteúdo Dinâmico com Fallback Seguro:**
   - Entidades editoriais e comerciais (`blog_posts`, `free_resources`, `products`, `courses`, `modules`, `lessons`, `pages`) utilizam tabelas dedicadas de tradução (`*_translations` com chave composta `(entity_id, locale)`) ou estrutura normalizada validada por Zod;
   - **Regra de Fallback no Admin/Site:** a Júlia pode publicar um artigo ou curso primeiro em apenas um idioma (ex.: `pt`), e o site exibe aviso discreto de idioma original quando acessado em `it` (ou permite marcar o conteúdo como exclusivo de um idioma, evitando páginas vazias ou duplicação forçada);
   - Slugs podem ser localizados por idioma (ex.: `/pt/cursos/italiano-basico` e `/it/corsi/italiano-base` ou slug compartilhado com tabela de mapeamento para alternar idioma sem cair em 404).
4. **E-mails, Certificados e Tutor IA:**
   - Cada usuário possui `preferredLocale` (`'pt' | 'it'`), usado em e-mails transacionais (Resend) e na interface da Área do Aluno;
   - O Tutor IA detecta e responde no idioma da pergunta do aluno (`PT-BR` ou `IT`), podendo consultar fontes bilíngues.

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Apenas PT-BR** | Menor complexidade inicial. | Impede atrair falantes de italiano interessados em Português com SEO nativo em italiano. | Decisão explícita por plataforma 100% bilíngue desde o lançamento. |
| **Domínios separados (`.com.br` e `.it`)** | Custo extra de domínio, SSL e divisão de autoridade de SEO. | Complexidade extra de cookies de sessão cross-domain. | Subdiretórios `/pt` e `/it` no mesmo domínio concentram autoridade de SEO e simplificam autenticação. |

## Consequências

- **Positivas:** SEO orgânico excelente em dois idiomas, experiência impecável para brasileiros e italianos, e zero retrabalho futuro nas tabelas e rotas.
- **Atenções:** Todo novo texto de interface criado durante o desenvolvimento deve obrigatoriamente existir em `messages/pt.json` e `messages/it.json` (validado automaticamente por teste unitário no CI para impedir chaves órfãs!).
