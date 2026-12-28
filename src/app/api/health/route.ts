import { NextResponse } from "next/server";
import { parseEnv } from "@/application/env";
import { CheckHealthUseCase } from "@/application/health/check-health";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgHealthCheckAdapter } from "@/infrastructure/health/pg-health-check.adapter";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const dynamic = "force-dynamic";

/**
 * Endpoint público de saúde profunda (`GET /api/health`) consumido pelo Coolify e UptimeRobot.
 * Responde `200` com `status: "ok"` somente quando banco e heartbeat do worker estão `up`;
 * qualquer outro estado (inclusive heartbeat ausente/expirado) responde `503` com `status: "degraded"`.
 * Não expõe segredos, versões internas nem mensagens de erro do banco.
 */
export const GET = withRouteHandler(async (): Promise<NextResponse> => {
  const envResult = parseEnv(process.env);
  if (!envResult.ok) {
    return NextResponse.json(
      {
        status: "degraded",
        checks: { database: "down", workerHeartbeat: "down" },
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const adapter = new PgHealthCheckAdapter(envResult.data.DATABASE_URL);
  const useCase = new CheckHealthUseCase(adapter, new SystemClockAdapter());
  const result = await useCase.execute({
    workerMaxAgeMs: envResult.data.WORKER_HEARTBEAT_MAX_AGE_MS,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        status: "degraded",
        checks: { database: "down", workerHeartbeat: "down" },
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const httpStatus = result.data.status === "ok" ? 200 : 503;
  return NextResponse.json(result.data, {
    status: httpStatus,
    headers: { "Cache-Control": "no-store" },
  });
});
