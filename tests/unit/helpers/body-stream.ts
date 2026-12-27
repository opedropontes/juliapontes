import { NextRequest } from "next/server";

export interface TrackedBody {
  readonly stream: ReadableStream<Uint8Array>;
  readonly pulled: number;
  readonly emitted: number;
  readonly cancelled: boolean;
}

/**
 * Stream de corpo controlável: conta pulls/bytes emitidos e cancelamento para
 * provar que o handler rejeita (401/413) ANTES de consumir o corpo.
 */
export function createTrackedBody(source: Uint8Array | number, chunkSize?: number): TrackedBody {
  const bytes = typeof source === "number" ? null : source;
  const totalBytes = typeof source === "number" ? source : source.byteLength;
  const step = chunkSize ?? Math.max(totalBytes, 1);
  let pulled = 0;
  let emitted = 0;
  let cancelled = false;

  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        pulled += 1;
        if (emitted >= totalBytes) {
          controller.close();
          return;
        }
        const nextSize = Math.min(step, totalBytes - emitted);
        const chunk = bytes
          ? bytes.slice(emitted, emitted + nextSize)
          : new Uint8Array(nextSize);
        emitted += nextSize;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    },
    // highWaterMark 0: só puxa bytes quando o consumidor realmente lê (sem prefetch eager).
    { highWaterMark: 0 },
  );

  return {
    stream,
    get pulled() {
      return pulled;
    },
    get emitted() {
      return emitted;
    },
    get cancelled() {
      return cancelled;
    },
  };
}

/**
 * Cria um `NextRequest` com corpo stream (duplex) para simular uploads/chunked sem
 * precisar alocar o payload inteiro em memória.
 */
export function createNextStreamRequest(
  path: string,
  body: TrackedBody,
  headers: Record<string, string>,
): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    body: body.stream,
    duplex: "half",
    headers,
  });
}
