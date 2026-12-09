"use client";

import { useCallback, useEffect, useState } from "react";
import AccessCodeForm from "@/components/AccessCodeForm";
import type { UsageSummary } from "@/lib/usage/limits";

/**
 * Teacher usage page (not linked from the student app). Read-only: limits,
 * model and the kill switch are set with environment variables.
 * Loading this page reads usage counters only — it never calls the AI.
 */
type Usage = UsageSummary & {
  featureLabels: Record<string, string>;
  mode: "practice" | "live" | "disabled";
  setupProblem: string | null;
  storageCheck: "ok" | "failed";
};

const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;
const int = (n: number) => n.toLocaleString("en-US");

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">
        {value}
      </p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

function Meter({
  used,
  limit,
  label,
}: {
  used: number;
  limit: number;
  label: string;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-gray-700">{label}</span>
        <span className="tabular-nums text-gray-600">
          {int(used)} / {int(limit)} · {int(Math.max(0, limit - used))} left
        </span>
      </div>
      <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
        <div
          className={`h-full ${pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function TeacherPage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [state, setState] = useState<"loading" | "login" | "ready" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const res = await fetch("/api/usage", { cache: "no-store" });
      const data = await res.json();
      if (res.status === 401) return setState("login");
      if (!res.ok) throw new Error(data.error ?? "Could not load usage.");
      setUsage(data as Usage);
      setState("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load usage.");
      setState("error");
    }
  }, []);

  // Reads usage counters only (no AI call).
  useEffect(() => {
    load();
  }, [load]);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">AI usage</h1>
            <p className="text-sm text-gray-500">
              For the teacher. Students cannot see this page’s data.
            </p>
          </div>
          {state === "ready" && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={load}
                className="text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/access", { method: "DELETE" });
                  setUsage(null);
                  setState("login");
                }}
                className="text-sm text-gray-500 hover:text-gray-800"
              >
                Sign out
              </button>
            </div>
          )}
        </header>

        {state === "loading" && (
          <p className="text-sm text-gray-500">Loading…</p>
        )}
        {state === "login" && (
          <AccessCodeForm role="teacher" onSuccess={load} />
        )}
        {state === "error" && <p className="text-sm text-red-600">{error}</p>}

        {state === "ready" && usage && (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={`px-2.5 py-1 rounded-full font-semibold ${
                  usage.mode === "live"
                    ? "bg-emerald-100 text-emerald-800"
                    : usage.mode === "disabled"
                      ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {usage.mode === "live"
                  ? "Live AI"
                  : usage.mode === "disabled"
                    ? "AI turned off (kill switch)"
                    : "Practice mode (no AI cost)"}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
                Models:{" "}
                {[
                  ...new Set(
                    Object.values(usage.byFeature)
                      .filter((f) => f.requests > 0 || f.practice > 0)
                      .map((f) => f.model),
                  ),
                ].join(", ") || usage.pricing.model}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
                Storage:{" "}
                {usage.storage === "redis"
                  ? "shared (Upstash Redis)"
                  : "this server only (development)"}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full font-semibold ${usage.storageCheck === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-100 text-red-800"}`}
              >
                Storage check:{" "}
                {usage.storageCheck === "ok"
                  ? "read and write OK"
                  : "FAILED — live AI will be refused"}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
                Day: {usage.day}
              </span>
            </div>
            {usage.setupProblem && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                Live AI is refused until this is fixed: {usage.setupProblem}.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <Stat
                label="AI requests (whole period)"
                value={int(usage.used.total)}
                sub={`${int(usage.remaining.total)} remaining`}
              />
              <Stat
                label="AI requests today"
                value={int(usage.used.today)}
                sub={`${int(usage.remaining.today)} remaining today`}
              />
              <Stat
                label="Estimated cost"
                value={usd(usage.estimatedCostUSD)}
                sub="Estimate from token counts"
              />
            </div>

            <section className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-gray-900">Allowance</h2>
              <Meter
                label="Today (whole class)"
                used={usage.used.today}
                limit={usage.limits.globalDay}
              />
              <Meter
                label="Whole project period"
                used={usage.used.total}
                limit={usage.limits.total}
              />
              <p className="text-xs text-gray-500">
                Each student device may make up to {usage.limits.perSessionDay}{" "}
                AI requests per day.
              </p>
            </section>

            <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="text-left font-medium px-4 py-2">
                      AI function
                    </th>
                    <th className="text-right font-medium px-3 py-2">
                      Requests
                    </th>
                    <th className="text-right font-medium px-3 py-2">
                      Input tokens
                    </th>
                    <th className="text-right font-medium px-3 py-2">
                      Output tokens
                    </th>
                    <th className="text-right font-medium px-3 py-2">Errors</th>
                    <th className="text-left font-medium px-3 py-2">Model</th>
                    <th className="text-right font-medium px-3 py-2">
                      Est. cost
                    </th>
                    <th className="text-right font-medium px-4 py-2">
                      Practice (free)
                    </th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {Object.entries(usage.byFeature).map(([k, f]) => (
                    <tr key={k} className="border-t border-gray-100">
                      <td className="px-4 py-2 text-gray-900">
                        {usage.featureLabels[k] ?? k}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {int(f.requests)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {int(f.inputTokens)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {int(f.outputTokens)}
                      </td>
                      <td className="px-3 py-2 text-right">{int(f.errors)}</td>
                      <td
                        className="px-3 py-2 text-left text-gray-600"
                        title={`$${f.inputPer1M} / $${f.outputPer1M} per million input / output tokens`}
                      >
                        {f.model}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {usd(f.estimatedCostUSD)}
                      </td>
                      <td className="px-4 py-2 text-right text-gray-500">
                        {int(f.practice)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-gray-200 font-semibold">
                    <td className="px-4 py-2">Total</td>
                    <td className="px-3 py-2 text-right">
                      {int(
                        Object.values(usage.byFeature).reduce(
                          (s, f) => s + f.requests,
                          0,
                        ),
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {int(usage.tokens.input)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {int(usage.tokens.output)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {int(
                        Object.values(usage.byFeature).reduce(
                          (s, f) => s + f.errors,
                          0,
                        ),
                      )}
                    </td>
                    <td className="px-3 py-2" />
                    <td className="px-3 py-2 text-right">
                      {usd(usage.estimatedCostUSD)}
                    </td>
                    <td className="px-4 py-2 text-right text-gray-500">
                      {int(
                        Object.values(usage.byFeature).reduce(
                          (s, f) => s + f.practice,
                          0,
                        ),
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
            <p className="text-xs text-gray-400">
              Cost is estimated from token counts with each function&apos;s own
              model price (
              {[
                ...new Map(
                  Object.values(usage.byFeature).map((f) => [f.model, f]),
                ).values(),
              ]
                .map(
                  (f) =>
                    `${f.model}: $${f.inputPer1M} / $${f.outputPer1M} per million input / output tokens`,
                )
                .join("; ")}
              ). Check your OpenAI dashboard for actual charges.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
