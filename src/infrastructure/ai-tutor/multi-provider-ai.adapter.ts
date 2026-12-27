import { lookup } from "node:dns/promises";
import {
  computeDeterministicLocalEmbedding,
  EMBEDDING_DIMENSIONS,
  normalizeL2,
} from "@/domain/ai-tutor/embedding-math";
import { isPrivateOrReservedIp, validateExternalProviderBaseUrl } from "@/domain/ai-tutor/ssrf-guard";
import {
  AI_PROVIDER_CATALOG,
  LOCAL_DEV_EMBEDDING_SIGNATURE,
  type AiProviderId,
} from "@/domain/ai-tutor/types";
import { getModerationBlockedMessage } from "@/domain/moderation/content-moderator";
import type {
  AiTutorPort,
  EmbedTextInput,
  GeneratedAnswerOutput,
  GenerateGroundedAnswerInput,
  TestProviderConnectionInput,
} from "@/domain/ports/ai-tutor.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const REQUEST_TIMEOUT_MS = 25_000;
const CHAT_TIMEOUT_MS = 55_000;

/**
 * Extrai mensagem de erro curta e sanitizada de uma resposta HTTP externa para log de diagnóstico
 * (nunca registra cabeçalhos ou chaves de API).
 */
async function readSafeProviderErrorDetail(response: Response): Promise<string> {
  try {
    const text = (await response.text()).slice(0, 600);
    try {
      const parsed = JSON.parse(text) as {
        readonly error?: { readonly message?: string; readonly code?: string | number };
        readonly message?: string;
      };
      const raw = parsed.error?.message ?? parsed.message ?? text;
      return String(raw).replace(/\s+/gu, " ").trim().slice(0, 240);
    } catch {
      return text.replace(/\s+/gu, " ").trim().slice(0, 240);
    }
  } catch {
    return "";
  }
}

/**
 * Resolve o DNS do host externo para provedores customizados e bloqueia qualquer
 * redirecionamento/resolução para faixas privadas, loopback ou metadata OCI/AWS (anti-SSRF).
 */
async function assertSafeOutboundBaseUrl(
  provider: AiProviderId,
  baseUrl: string,
): Promise<Result<string, AppError>> {
  if (provider !== "OPENAI_COMPATIBLE") {
    return ok(baseUrl.replace(/\/+$/u, ""));
  }

  const staticCheck = validateExternalProviderBaseUrl(baseUrl);
  if (!staticCheck.ok) {
    return staticCheck;
  }

  const hostname = new URL(staticCheck.data).hostname;
  try {
    const resolved = await lookup(hostname, { all: true });
    if (resolved.length === 0) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "integrations.errors.unreachable"));
    }
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.ssrfBlocked"));
      }
    }
  } catch {
    return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "integrations.errors.unreachable"));
  }

  return staticCheck;
}

function buildLocalGroundedDemoAnswer(input: GenerateGroundedAnswerInput): GeneratedAnswerOutput {
  const { locale, chunks } = input;
  const topChunks = chunks.slice(0, 2);

  if (locale === "it") {
    const body =
      topChunks.length === 1
        ? `${topChunks[0]!.sectionLabel} [1]: ${topChunks[0]!.content}`
        : topChunks
            .map((chunk, idx) => `• **${chunk.sectionLabel}** [${idx + 1}]: ${chunk.content}`)
            .join("\n\n");

    const answer = [
      "Ecco quanto riportano i materiali dei tuoi corsi con la professoressa Júlia:",
      "",
      body,
      "",
      "Se desideri approfondire con un esempio personalizzato, puoi scrivere anche nella sezione dubbi della lezione.",
    ].join("\n");

    return Object.freeze({
      answer,
      tokensIn: Math.ceil(input.userPromptWithContext.length / 4),
      tokensOut: Math.ceil(answer.length / 4),
      usedLocalDemo: true,
    });
  }

  const body =
    topChunks.length === 1
      ? `**${topChunks[0]!.sectionLabel}** [1]: ${topChunks[0]!.content}`
      : topChunks
          .map((chunk, idx) => `• **${chunk.sectionLabel}** [${idx + 1}]: ${chunk.content}`)
          .join("\n\n");

  const answer = [
    "Com base nos materiais dos seus cursos com a professora Júlia:",
    "",
    body,
    "",
    "Se quiser aprofundar este ponto ou tirar uma dúvida específica da sua prática, você também pode publicar uma pergunta na aba de dúvidas da aula.",
  ].join("\n");

  return Object.freeze({
    answer,
    tokensIn: Math.ceil(input.userPromptWithContext.length / 4),
    tokensOut: Math.ceil(answer.length / 4),
    usedLocalDemo: true,
  });
}

/**
 * Adaptador multi-provedor de IA baseado em `fetch` nativo do Node 24 (zero dependência SDK extra,
 * 100% compatível com `linux/arm64` / Coolify).
 *
 * Provedores suportados:
 * - `GEMINI` (Google Gemini REST API v1beta, header `x-goog-api-key`)
 * - `OPENAI` (OpenAI REST API v1, `Authorization: Bearer`)
 * - `OPENROUTER` (OpenRouter REST API v1, `Authorization: Bearer` + `HTTP-Referer` + `X-Title`)
 * - `ANTHROPIC` (Anthropic Messages API v1, header `x-api-key` + `anthropic-version`)
 * - `OPENAI_COMPATIBLE` (qualquer endpoint HTTPS validado anti-SSRF)
 */
export class MultiProviderAiAdapter implements AiTutorPort {
  private readonly appUrl: string;

  constructor(config?: { readonly appUrl?: string }) {
    this.appUrl = config?.appUrl ?? "https://juliapontes.com.br";
  }

  async embedText(
    input: EmbedTextInput,
  ): Promise<Result<{ readonly embedding: readonly number[]; readonly signature: string }, AppError>> {
    const embeddingCfg = input.runtime.embedding;
    if (!embeddingCfg) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "aiTutor.errors.notConfigured"));
    }

    if (embeddingCfg.mode === "LOCAL_DEV") {
      return ok({
        embedding: computeDeterministicLocalEmbedding(input.text),
        signature: LOCAL_DEV_EMBEDDING_SIGNATURE,
      });
    }

    const safeUrl = await assertSafeOutboundBaseUrl(embeddingCfg.provider, embeddingCfg.baseUrl);
    if (!safeUrl.ok) return safeUrl;

    try {
      if (embeddingCfg.provider === "GEMINI") {
        const modelPath = embeddingCfg.model.startsWith("models/")
          ? embeddingCfg.model
          : `models/${embeddingCfg.model}`;
        const endpoint = `${safeUrl.data}/${modelPath}:embedContent`;

        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": embeddingCfg.apiKey,
          },
          body: JSON.stringify({
            model: modelPath,
            taskType: input.taskType,
            outputDimensionality: EMBEDDING_DIMENSIONS,
            content: {
              parts: [{ text: input.text }],
            },
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (!response.ok) {
          const detail = await readSafeProviderErrorDetail(response);
          console.warn(
            `[ai-tutor] embedding failed provider=GEMINI model=${embeddingCfg.model} status=${response.status} detail="${detail}"`,
          );
          return err(
            createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed", {
              provider: "GEMINI",
              status: response.status,
            }),
          );
        }

        const payload = (await response.json()) as {
          readonly embedding?: { readonly values?: readonly number[] };
        };
        const values = payload.embedding?.values;
        if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
          return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
        }

        return ok({
          embedding: normalizeL2(values),
          signature: embeddingCfg.signature,
        });
      }

      // OPENAI, OPENROUTER e OPENAI_COMPATIBLE compartilham /embeddings
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${embeddingCfg.apiKey}`,
      };
      if (embeddingCfg.provider === "OPENROUTER") {
        headers["HTTP-Referer"] = this.appUrl;
        headers["X-Title"] = "Julia Pontes";
      }

      const response = await fetch(`${safeUrl.data}/embeddings`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: embeddingCfg.model,
          input: input.text,
          dimensions: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        const detail = await readSafeProviderErrorDetail(response);
        console.warn(
          `[ai-tutor] embedding failed provider=${embeddingCfg.provider} model=${embeddingCfg.model} status=${response.status} detail="${detail}"`,
        );
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed", {
            provider: embeddingCfg.provider,
            status: response.status,
          }),
        );
      }

      const payload = (await response.json()) as {
        readonly data?: readonly { readonly embedding?: readonly number[] }[];
      };
      const values = payload.data?.[0]?.embedding;
      if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
      }

      return ok({
        embedding: normalizeL2(values),
        signature: embeddingCfg.signature,
      });
    } catch (error) {
      console.warn(
        `[ai-tutor] embedding exception provider=${embeddingCfg.provider} model=${embeddingCfg.model} error="${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}"`,
      );
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
    }
  }

  async generateGroundedAnswer(
    input: GenerateGroundedAnswerInput,
  ): Promise<Result<GeneratedAnswerOutput, AppError>> {
    if (!input.runtime.chat) {
      if (input.runtime.localDemoFallback) {
        return ok(buildLocalGroundedDemoAnswer(input));
      }
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "aiTutor.errors.notConfigured"));
    }

    const chatCfg = input.runtime.chat;
    const safeUrl = await assertSafeOutboundBaseUrl(chatCfg.provider, chatCfg.baseUrl);
    if (!safeUrl.ok) return safeUrl;

    try {
      if (chatCfg.provider === "GEMINI") {
        return await this.callGeminiChat(safeUrl.data, chatCfg.apiKey, chatCfg.model, input);
      }

      if (chatCfg.provider === "ANTHROPIC") {
        return await this.callAnthropicChat(safeUrl.data, chatCfg.apiKey, chatCfg.model, input);
      }

      return await this.callOpenAiCompatibleChat(
        chatCfg.provider,
        safeUrl.data,
        chatCfg.apiKey,
        chatCfg.model,
        input,
      );
    } catch (error) {
      console.warn(
        `[ai-tutor] chat exception provider=${chatCfg.provider} model=${chatCfg.model} error="${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}"`,
      );
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
    }
  }

  async testProviderConnection(
    input: TestProviderConnectionInput,
  ): Promise<Result<{ readonly okMessage: string }, AppError>> {
    const safeUrl = await assertSafeOutboundBaseUrl(input.provider, input.baseUrl);
    if (!safeUrl.ok) return safeUrl;

    const providerName = AI_PROVIDER_CATALOG[input.provider].displayName;

    try {
      if (input.provider === "GEMINI") {
        const modelPath = input.model.startsWith("models/") ? input.model : `models/${input.model}`;
        const response = await fetch(`${safeUrl.data}/${modelPath}`, {
          method: "GET",
          headers: { "x-goog-api-key": input.apiKey },
          signal: AbortSignal.timeout(12_000),
        });
        if (!response.ok) {
          return err(
            createAppError("EXTERNAL_PROVIDER_ERROR", 502, "integrations.errors.testFailed", {
              status: response.status,
            }),
          );
        }
        return ok({ okMessage: `${providerName} · ${input.model} respondeu corretamente.` });
      }

      if (input.provider === "ANTHROPIC") {
        const response = await fetch(`${safeUrl.data}/models`, {
          method: "GET",
          headers: {
            "x-api-key": input.apiKey,
            "anthropic-version": "2023-06-01",
          },
          signal: AbortSignal.timeout(12_000),
        });
        if (!response.ok) {
          return err(
            createAppError("EXTERNAL_PROVIDER_ERROR", 502, "integrations.errors.testFailed", {
              status: response.status,
            }),
          );
        }
        return ok({ okMessage: `${providerName} autenticado com sucesso.` });
      }

      // OPENAI, OPENROUTER e OPENAI_COMPATIBLE
      const headers: Record<string, string> = {
        Authorization: `Bearer ${input.apiKey}`,
      };
      if (input.provider === "OPENROUTER") {
        headers["HTTP-Referer"] = this.appUrl;
        headers["X-Title"] = "Julia Pontes";
      }

      const response = await fetch(`${safeUrl.data}/models`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(12_000),
      });

      if (!response.ok) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "integrations.errors.testFailed", {
            status: response.status,
          }),
        );
      }

      return ok({ okMessage: `${providerName} autenticado com sucesso.` });
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "integrations.errors.unreachable"));
    }
  }

  private async callGeminiChat(
    baseUrl: string,
    apiKey: string,
    model: string,
    input: GenerateGroundedAnswerInput,
  ): Promise<Result<GeneratedAnswerOutput, AppError>> {
    const modelPath = model.startsWith("models/") ? model : `models/${model}`;
    const contents = [
      ...input.history.map((turn) => ({
        role: turn.role === "ASSISTANT" ? "model" : "user",
        parts: [{ text: turn.content }],
      })),
      {
        role: "user",
        parts: [{ text: input.userPromptWithContext }],
      },
    ];

    const response = await fetch(`${baseUrl}/${modelPath}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: input.systemPrompt }],
        },
        contents,
        safetySettings: [
          { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
          { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
          { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
          { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
        ],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 2048,
        },
      }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = await readSafeProviderErrorDetail(response);
      console.warn(
        `[ai-tutor] chat failed provider=GEMINI model=${model} status=${response.status} detail="${detail}"`,
      );
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed", {
          provider: "GEMINI",
          status: response.status,
        }),
      );
    }

    const payload = (await response.json()) as {
      readonly promptFeedback?: { readonly blockReason?: string };
      readonly candidates?: readonly {
        readonly finishReason?: string;
        readonly content?: { readonly parts?: readonly { readonly text?: string }[] };
      }[];
      readonly usageMetadata?: {
        readonly promptTokenCount?: number;
        readonly candidatesTokenCount?: number;
      };
    };

    if (
      payload.promptFeedback?.blockReason ||
      payload.candidates?.[0]?.finishReason === "SAFETY"
    ) {
      return ok({
        answer: getModerationBlockedMessage(input.locale),
        tokensIn: payload.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: 0,
        usedLocalDemo: false,
      });
    }

    const answerText = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!answerText) {
      console.warn(`[ai-tutor] empty chat content provider=GEMINI model=${model}`);
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
    }

    return ok({
      answer: answerText,
      tokensIn: payload.usageMetadata?.promptTokenCount ?? 0,
      tokensOut: payload.usageMetadata?.candidatesTokenCount ?? 0,
      usedLocalDemo: false,
    });
  }

  private async callOpenAiCompatibleChat(
    provider: AiProviderId,
    baseUrl: string,
    apiKey: string,
    model: string,
    input: GenerateGroundedAnswerInput,
  ): Promise<Result<GeneratedAnswerOutput, AppError>> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === "OPENROUTER") {
      headers["HTTP-Referer"] = this.appUrl;
      headers["X-Title"] = "Julia Pontes";
    }

    const messages = [
      { role: "system", content: input.systemPrompt },
      ...input.history.map((turn) => ({
        role: turn.role === "ASSISTANT" ? "assistant" : "user",
        content: turn.content,
      })),
      { role: "user", content: input.userPromptWithContext },
    ];

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: 2048,
        messages,
      }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = await readSafeProviderErrorDetail(response);
      console.warn(
        `[ai-tutor] chat failed provider=${provider} model=${model} status=${response.status} detail="${detail}"`,
      );
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed", {
          provider,
          status: response.status,
        }),
      );
    }

    const payload = (await response.json()) as {
      readonly model?: string;
      readonly choices?: readonly {
        readonly finish_reason?: string | null;
        readonly message?: { readonly content?: string | null };
      }[];
      readonly usage?: {
        readonly prompt_tokens?: number;
        readonly completion_tokens?: number;
      };
    };

    const answerText = payload.choices?.[0]?.message?.content?.trim() ?? "";
    if (!answerText) {
      console.warn(
        `[ai-tutor] empty chat content provider=${provider} requestedModel=${model} resolvedModel=${payload.model ?? "unknown"} finishReason=${payload.choices?.[0]?.finish_reason ?? "unknown"}`,
      );
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
    }

    return ok({
      answer: answerText,
      tokensIn: payload.usage?.prompt_tokens ?? 0,
      tokensOut: payload.usage?.completion_tokens ?? 0,
      usedLocalDemo: false,
    });
  }

  private async callAnthropicChat(
    baseUrl: string,
    apiKey: string,
    model: string,
    input: GenerateGroundedAnswerInput,
  ): Promise<Result<GeneratedAnswerOutput, AppError>> {
    const messages = [
      ...input.history.map((turn) => ({
        role: turn.role === "ASSISTANT" ? "assistant" : "user",
        content: turn.content,
      })),
      { role: "user", content: input.userPromptWithContext },
    ];

    const response = await fetch(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.25,
        system: input.systemPrompt,
        messages,
      }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = await readSafeProviderErrorDetail(response);
      console.warn(
        `[ai-tutor] chat failed provider=ANTHROPIC model=${model} status=${response.status} detail="${detail}"`,
      );
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed", {
          provider: "ANTHROPIC",
          status: response.status,
        }),
      );
    }

    const payload = (await response.json()) as {
      readonly content?: readonly { readonly type?: string; readonly text?: string }[];
      readonly usage?: {
        readonly input_tokens?: number;
        readonly output_tokens?: number;
      };
    };

    const answerText = (payload.content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("")
      .trim();

    if (!answerText) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "aiTutor.errors.providerFailed"));
    }

    return ok({
      answer: answerText,
      tokensIn: payload.usage?.input_tokens ?? 0,
      tokensOut: payload.usage?.output_tokens ?? 0,
      usedLocalDemo: false,
    });
  }
}
