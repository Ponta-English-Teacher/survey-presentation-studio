import { NextRequest, NextResponse } from "next/server";
import {
  aiDisabled,
  AI_FEATURES,
  featureModel,
  liveSetupProblem,
  type AiFeature,
} from "@/lib/ai-protection";
import { isMockMode } from "@/lib/presentation-coach/service";
import { sessionFromCookieHeader } from "@/lib/security/session";
import { keys, usageConfig, usageSummary } from "@/lib/usage/limits";
import { usageStoreFor } from "@/lib/usage/store";

export const dynamic = "force-dynamic";

/** Teacher-only usage summary. Read-only: limits and the kill switch are environment variables. */
export async function GET(request: NextRequest) {
  const env = process.env;
  const session = sessionFromCookieHeader(request.headers.get("cookie"), env);
  if (session?.role !== "teacher") {
    return NextResponse.json(
      { error: "Teacher access only.", code: "teacher_required" },
      { status: 401 },
    );
  }
  const store = usageStoreFor(env);
  // Storage check: one write (INCRBY + EXPIRE) and one read (GET) on this app's own health key.
  let storageCheck: "ok" | "failed" = "failed";
  try {
    const n = await store.incr(keys.health, 1, 86_400);
    if ((await store.get(keys.health)) >= n) storageCheck = "ok";
  } catch (e) {
    console.error("Usage store check failed:", e);
  }
  try {
    const cfg = usageConfig(env);
    // Each function's cost is estimated with the model it actually uses (e.g. advice: gpt-6.2-sol).
    const models = Object.fromEntries(
      (Object.keys(AI_FEATURES) as AiFeature[]).map((f) => [
        f,
        featureModel(f, env, cfg.model),
      ]),
    );
    const summary = await usageSummary(
      store,
      cfg,
      Object.keys(AI_FEATURES),
      new Date(),
      models,
    );
    return NextResponse.json({
      ...summary,
      featureLabels: Object.fromEntries(
        Object.entries(AI_FEATURES).map(([k, v]) => [k, v.label]),
      ),
      mode: aiDisabled(env)
        ? "disabled"
        : isMockMode(env)
          ? "practice"
          : "live",
      setupProblem: isMockMode(env) ? null : liveSetupProblem(env, store),
      storageCheck,
    });
  } catch {
    return NextResponse.json(
      { error: "Usage data is unavailable right now." },
      { status: 503 },
    );
  }
}
