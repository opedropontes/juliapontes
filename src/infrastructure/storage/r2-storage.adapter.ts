import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  ObjectStoragePort,
  StorageDownloadResolution,
} from "@/domain/ports/content.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), ".local-storage");

function resolveSafeLocalPath(cleanKey: string): string | null {
  const normalized = cleanKey.replace(/\\/gu, "/").replace(/^\/+/u, "");
  if (!normalized || normalized.includes("..") || normalized.includes("\0")) {
    return null;
  }
  const resolved = path.resolve(LOCAL_STORAGE_ROOT, normalized);
  if (!resolved.startsWith(`${LOCAL_STORAGE_ROOT}${path.sep}`)) {
    return null;
  }
  return resolved;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function encodeRfc3986(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/gu,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function sanitizePdfText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/[^A-Za-z0-9 .,;:!?/-]/gu, " ")
    .slice(0, 88);
}

/**
 * Gera um PDF válido minimalista (`%PDF-1.4`) em memória para validação local quando
 * o bucket privado Cloudflare R2 ainda não possui credenciais configuradas no ambiente dev.
 */
function buildDevSamplePdf(title: string): Buffer {
  const safeTitle = sanitizePdfText(title);
  const streamContent = `BT\n/F1 18 Tf\n56 760 Td\n(Julia Pontes - Material de Estudo) Tj\n0 -28 Td\n/F1 13 Tf\n(${safeTitle}) Tj\n0 -24 Td\n/F1 11 Tf\n(Arquivo de demonstracao local. Em producao, o arquivo original e servido do R2 privado.) Tj\nET`;

  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    `5 0 obj << /Length ${Buffer.byteLength(streamContent, "utf8")} >> stream\n${streamContent}\nendstream endobj`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${obj}\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

/**
 * Adaptador Cloudflare R2 (S3-compatível com URLs assinadas AWS SigV4 via `node:crypto` nativo).
 * Sem SDK pesado; em desenvolvimento local sem credenciais R2 entrega PDF de demonstração válido.
 */
export class CloudflareR2StorageAdapter implements ObjectStoragePort {
  constructor(
    private readonly config: {
      readonly accountId: string | undefined;
      readonly accessKeyId: string | undefined;
      readonly secretAccessKey: string | undefined;
      readonly bucket: string | undefined;
      readonly isProductionHttps: boolean;
    },
  ) {}

  private isConfigured(): boolean {
    return Boolean(
      this.config.accountId &&
        this.config.accessKeyId &&
        this.config.secretAccessKey &&
        this.config.bucket,
    );
  }

  async resolveFileDownload(input: {
    readonly objectKey: string;
    readonly fileName: string;
    readonly fallbackTitle: string;
    readonly expiresInSeconds?: number;
  }): Promise<Result<StorageDownloadResolution, AppError>> {
    const cleanKey = input.objectKey.replace(/^\/+/u, "");
    if (!cleanKey || cleanKey.includes("..")) {
      return err(createAppError("VALIDATION_ERROR", 400, "errors.generic"));
    }

    if (!this.isConfigured()) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      return ok({
        kind: "buffer",
        bytes: buildDevSamplePdf(input.fallbackTitle),
        contentType: "application/pdf",
        fileName: input.fileName,
      });
    }

    const accountId = this.config.accountId!;
    const accessKeyId = this.config.accessKeyId!;
    const secretAccessKey = this.config.secretAccessKey!;
    const bucket = this.config.bucket!;
    const expires = Math.max(15, Math.min(input.expiresInSeconds ?? 60, 300));

    const host = `${accountId}.r2.cloudflarestorage.com`;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/gu, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const canonicalUri = `/${encodeRfc3986(bucket)}/${cleanKey
      .split("/")
      .map(encodeRfc3986)
      .join("/")}`;

    const queryPairs: ReadonlyArray<readonly [string, string]> = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${accessKeyId}/${credentialScope}`],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(expires)],
      ["X-Amz-SignedHeaders", "host"],
      [
        "response-content-disposition",
        `attachment; filename="${input.fileName.replace(/["\\\r\n]/gu, "")}"`,
      ],
    ];

    const canonicalQuery = [...queryPairs]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join("&");

    const canonicalRequest = [
      "GET",
      canonicalUri,
      canonicalQuery,
      `host:${host}\n`,
      "host",
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

    const signedUrl = `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
    return ok({ kind: "signed_url", url: signedUrl });
  }

  private static readonly devObjectStore = new Map<string, Uint8Array>();

  async readObjectBytes(input: {
    readonly objectKey: string;
    readonly fallbackTitle: string;
  }): Promise<Result<Uint8Array, AppError>> {
    const cleanKey = input.objectKey.replace(/^\/+/u, "");
    if (!cleanKey || cleanKey.includes("..")) {
      return err(createAppError("VALIDATION_ERROR", 400, "errors.generic"));
    }

    if (!this.isConfigured()) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      const localPath = resolveSafeLocalPath(cleanKey);
      if (localPath) {
        try {
          const data = await readFile(localPath);
          return ok(new Uint8Array(data));
        } catch {
          // arquivo ainda não existe localmente — tenta fallback em memória / PDF demo
        }
      }
      const stored = CloudflareR2StorageAdapter.devObjectStore.get(cleanKey);
      if (stored) {
        return ok(stored);
      }
      return ok(new Uint8Array(buildDevSamplePdf(input.fallbackTitle)));
    }

    const signedRes = await this.resolveFileDownload({
      objectKey: cleanKey,
      fileName: cleanKey.split("/").pop() ?? "file.pdf",
      fallbackTitle: input.fallbackTitle,
      expiresInSeconds: 60,
    });
    if (!signedRes.ok) {
      return signedRes;
    }
    if (signedRes.data.kind === "buffer") {
      return ok(new Uint8Array(signedRes.data.bytes));
    }

    try {
      const response = await fetch(signedRes.data.url, {
        method: "GET",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      const arr = await response.arrayBuffer();
      return ok(new Uint8Array(arr));
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
    }
  }

  async putObjectBytes(input: {
    readonly objectKey: string;
    readonly bytes: Uint8Array;
    readonly contentType: string;
  }): Promise<Result<void, AppError>> {
    const cleanKey = input.objectKey.replace(/^\/+/u, "");
    if (!cleanKey || cleanKey.includes("..")) {
      return err(createAppError("VALIDATION_ERROR", 400, "errors.generic"));
    }

    if (!this.isConfigured()) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      const localPath = resolveSafeLocalPath(cleanKey);
      if (!localPath) {
        return err(createAppError("VALIDATION_ERROR", 400, "errors.generic"));
      }
      try {
        await mkdir(path.dirname(localPath), { recursive: true });
        await writeFile(localPath, Buffer.from(input.bytes));
      } catch {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }
      if (CloudflareR2StorageAdapter.devObjectStore.size > 200) {
        CloudflareR2StorageAdapter.devObjectStore.clear();
      }
      CloudflareR2StorageAdapter.devObjectStore.set(cleanKey, new Uint8Array(input.bytes));
      return ok(undefined);
    }

    const accountId = this.config.accountId!;
    const accessKeyId = this.config.accessKeyId!;
    const secretAccessKey = this.config.secretAccessKey!;
    const bucket = this.config.bucket!;

    const host = `${accountId}.r2.cloudflarestorage.com`;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/gu, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const payloadHash = createHash("sha256").update(input.bytes).digest("hex");

    const canonicalUri = `/${encodeRfc3986(bucket)}/${cleanKey
      .split("/")
      .map(encodeRfc3986)
      .join("/")}`;

    const canonicalHeaders = [
      `content-type:${input.contentType}`,
      `host:${host}`,
      `x-amz-content-sha256:${payloadHash}`,
      `x-amz-date:${amzDate}`,
    ].join("\n");
    const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest = [
      "PUT",
      canonicalUri,
      "",
      `${canonicalHeaders}\n`,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    try {
      const response = await fetch(`https://${host}${canonicalUri}`, {
        method: "PUT",
        headers: {
          "Content-Type": input.contentType,
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amzDate,
          Authorization: authorization,
        },
        body: Buffer.from(input.bytes),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      return ok(undefined);
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
    }
  }

  async deleteObject(objectKey: string): Promise<Result<void, AppError>> {
    const cleanKey = objectKey.replace(/^\/+/u, "");
    if (!cleanKey || cleanKey.includes("..")) {
      return err(createAppError("VALIDATION_ERROR", 400, "errors.generic"));
    }

    if (!this.isConfigured()) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      CloudflareR2StorageAdapter.devObjectStore.delete(cleanKey);
      const localPath = resolveSafeLocalPath(cleanKey);
      if (localPath) {
        try {
          await unlink(localPath);
        } catch {
          // ignora se já não existir
        }
      }
      return ok(undefined);
    }

    const accountId = this.config.accountId!;
    const accessKeyId = this.config.accessKeyId!;
    const secretAccessKey = this.config.secretAccessKey!;
    const bucket = this.config.bucket!;

    const host = `${accountId}.r2.cloudflarestorage.com`;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/gu, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const payloadHash = sha256Hex("");

    const canonicalUri = `/${encodeRfc3986(bucket)}/${cleanKey
      .split("/")
      .map(encodeRfc3986)
      .join("/")}`;

    const canonicalHeaders = [
      `host:${host}`,
      `x-amz-content-sha256:${payloadHash}`,
      `x-amz-date:${amzDate}`,
    ].join("\n");
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest = [
      "DELETE",
      canonicalUri,
      "",
      `${canonicalHeaders}\n`,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    try {
      const response = await fetch(`https://${host}${canonicalUri}`, {
        method: "DELETE",
        headers: {
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amzDate,
          Authorization: authorization,
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok && response.status !== 404) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      return ok(undefined);
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
    }
  }
}
