# ADR-0008 — Integração com Bancos de Mídia Royalty-Free (Unsplash, Pexels e Pixabay) com Ingestão para R2

- **Status:** Aceita
- **Data:** 2026-12-26

## Contexto

Para manter o blog bilíngue, a área gratuita e os cursos visualmente estimulantes sem depender sempre de produção fotográfica própria, a Júlia e eventuais editores/assistentes (`ADMIN` e `EDITOR`) precisam buscar e incorporar facilmente **fotografias, ilustrações e vídeos curtos royalty-free** de plataformas como **Unsplash**, **Pexels** e **Pixabay** diretamente de dentro do painel administrativo e do editor de aulas/artigos.

Entretanto, incorporar URLs externas diretamente (*hotlinking*) nas páginas públicas violaria o princípio de privacidade da plataforma (enviando o IP do visitante a terceiros antes do consentimento sob LGPD/GDPR), criaria risco de *link rot* (imagens quebradas caso removidas na origem) e degradaria o *performance budget*.

## Decisão

1. **Abstração Hexagonal (`StockMediaProviderPort`):**
   - Criar `StockMediaProviderPort` em `src/domain/ports/` com 3 adaptadores server-side plugáveis na v1:
     - **`UnsplashAdapter`:** fotografias editoriais de alta resolução (com disparo obrigatório do endpoint `download_location` exigido pelos termos da API Unsplash e persistência do crédito do fotógrafo);
     - **`PexelsAdapter`:** fotografias e **vídeos curtos** royalty-free (MP4 HD);
     - **`PixabayAdapter`:** fotografias, **ilustrações** e **vídeos curtos** royalty-free.
   - As chaves de API ficam exclusivamente no backend (Coolify env vars), nunca expostas ao navegador; a busca via `/api/admin/media/stock/search` é restrita a usuários autenticados `ADMIN`/`EDITOR` com cache curto e rate limit.
2. **Ingestão Server-Side para o Cloudflare R2 (Zero Hotlink):**
   - Ao escolher uma foto/ilustração/vídeo no modal do painel, o backend faz o download validado do arquivo, verifica **whitelist estrita de domínios oficiais dos provedores** (defesa contra SSRF), valida *magic bytes*, tipo MIME e limite de tamanho (`<= 10 MB` para imagens, `<= 20 MB` para vídeos curtos de apoio visual);
   - Imagens são otimizadas/redimensionadas com **`sharp`** (compilado para `linux/arm64`) e salvas no bucket **`juliapontes-assets`** no Cloudflare R2;
   - Metadados, textos alternativos bilíngues (`alt_pt`, `alt_it`) e atribuição de licença (`source_provider`, `author_name`, `author_url`, `license_label`) são persistidos na tabela **`media_assets`**, permitindo **reutilização na Biblioteca de Mídia** e exibição discreta de crédito quando aplicável.
3. **Separação Clara entre Vídeos Curtos de Apoio e Vídeo-Aulas Longas:**
   - Clipes curtos royalty-free (`<= 20 MB`, ex.: ambientação cultural ou ilustrações em movimento) ficam no R2 servidos do próprio domínio sem rastreio externo;
   - Vídeo-aulas completas continuam seguindo a `VideoProviderPort` ([ADR-0003](./0003-hospedagem-videos-youtube-para-stream.md)).

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Hotlink direto de `images.unsplash.com` / `pixabay.com`** | Menor trabalho de backend. | Vaza IP do visitante para terceiros (atrito LGPD/GDPR), risco de imagem quebrar e sem controle de cache/AVIF próprio. | Incompatível com os requisitos de privacidade e performance da plataforma. |
| **Apenas upload manual (sem integração no Admin)** | Zero integração com APIs de estoque. | Fricção diária para a Júlia/editores (baixar, redimensionar, subir e anotar créditos manualmente). | Reduz produtividade editorial e estimula telas menos ricas visualmente. |

## Consequências

- **Positivas:** Fluxo editorial fluido (busca unificada de fotos, ilustrações e vídeos curtos dentro do próprio editor), privacidade 100% preservada (zero chamadas a terceiros nas páginas públicas), imagens sempre rápidas/otimizadas e rastreabilidade de licenças/créditos.
- **Atenções:** Implementar validação rigorosa anti-SSRF (proibindo redirecionamentos para IPs privados/loopback) e monitorar cotas gratuitas das APIs (Unsplash 50 req/h no modo demo → solicitar aprovação de produção gratuita para 5.000 req/h antes do go-live).
