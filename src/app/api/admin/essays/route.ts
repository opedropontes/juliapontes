import { NextResponse } from "next/server";
import { createAssessmentsContainer } from "@/application/assessments/container";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";

export async function GET() {
  const { actor } = await getServerSessionActor();
  const container = createAssessmentsContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.assessmentsService.listEssayQueue(actor);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ essays: res.data }, { headers: { "Cache-Control": "no-store" } });
}
