# ADR-0003 — Hospedagem de Vídeos (YouTube Inicial atrás de `VideoProviderPort`)

- **Status:** Aceita (com evolução planejada — ver `DT-01`)
- **Data:** 2026-12-25

## Contexto

A plataforma oferecerá vídeo-aulas gratuitas (área aberta e blog) e vídeo-aulas pagas (cursos gravados e gravações de turmas ao vivo). Servir arquivos MP4 pesados diretamente da VPS ou de um bucket R2 degradaria a experiência mobile (ausência de streaming adaptativo HLS) e consumiria recursos desnecessários.

Ao mesmo tempo, no estágio inicial do projeto, o objetivo é manter o custo fixo mensal próximo de zero enquanto se valida o catálogo pago, sem engessar a migração futura para um serviço dedicado de streaming com DRM/tokens assinados.

## Decisão

1. Utilizar **YouTube** na v1:
   - Vídeos **públicos** para aulas gratuitas e conteúdo editorial (gerando tráfego orgânico e SEO a custo zero);
   - Vídeos **não-listados** (*unlisted*) para aulas pagas e gravações de turmas.
2. Abstrair toda referência a vídeo atrás da porta `VideoProviderPort` e armazenar no banco os campos normalizados `videoProvider` (`'youtube' | 'bunny_stream' | 'cloudflare_stream'`), `videoExternalId` e `videoMetadata` — nunca acoplando URLs cruas do YouTube diretamente nas telas do EAD.
3. Registrar formalmente a limitação de proteção de conteúdo de vídeos não-listados no YouTube como dívida técnica consciente **`DT-01`** em [`docs/planning/dividas-tecnicas.md`](../planning/dividas-tecnicas.md), com gatilho objetivo para ativação do adaptador **Bunny Stream** (ou **Cloudflare Stream**).

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida agora |
| :--- | :--- | :--- | :--- |
| **YouTube (gratuitas) + Bunny Stream (pagas)** | Exige conta adicional e integração de upload/tokens assinados já na v1. | Excelente custo-benefício (HLS adaptativo + anti-pirataria). | Decisão do stakeholder priorizar custo zero de vídeo no lançamento; arquitetura já nasce pronta para plugar Bunny Stream sem reescrita. |
| **Cloudflare Stream** | Unificado na conta Cloudflare. | Custo por minutos armazenados (US\$ 5 / 1.000 min/mês) cresce rápido com gravações de turmas ao vivo. | Custo recorrente mais alto a médio prazo que Bunny Stream. |
| **MP4 privado no R2** | Sem custo de egress. | Sem HLS adaptativo (trava no 4G) e facilmente baixável via navegador. | Experiência inferior para alunos em dispositivos móveis. |

## Consequências

- **Positivas:** Custo zero de vídeo no lançamento, streaming adaptativo garantido pela infraestrutura do YouTube e migração futura de baixo risco via `VideoProviderPort`.
- **Riscos aceitos (`DT-01`):** Alunos mal-intencionados podem extrair e compartilhar a URL de um vídeo não-listado. Mitigação imediata: player padronizado com `youtube-nocookie.com` + anexos/apostilas PDF mantidos estritamente em **Cloudflare R2 privado com URL assinada e marca d'água dinâmica**.
