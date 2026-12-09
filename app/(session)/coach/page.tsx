"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import AccessCodeForm from "@/components/AccessCodeForm";
import { CopyButton, FindingCard } from "@/components/advice/AdviceView";
import { buildAdviceRequest } from "@/lib/advice/request";
import { gammaPrompt } from "@/lib/advice/gamma";
import { presentedVerdict, researchFit } from "@/lib/research-fit";
import ResearchFitWarning from "@/components/ResearchFitWarning";
import type { AdviceResult } from "@/lib/advice/types";
import type { ExpressResult } from "@/lib/presentation-builder/express";

const VERDICT_STYLE: Record<string, string> = {
  supported: "bg-emerald-100 text-emerald-800",
  "partly supported": "bg-amber-100 text-amber-800",
  mixed: "bg-amber-100 text-amber-800",
  "not supported": "bg-rose-100 text-rose-800",
  "cannot be evaluated": "bg-gray-200 text-gray-800",
};

// ── Optional tool: say my own idea in English ─────────────────────────────────

function EnglishHelp() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExpressResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);

  async function help() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/express-comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, slideTitle: "My own comment", facts: [] }),
      });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required")
        return setNeedAccess(true);
      if (!res.ok) throw new Error(data.error ?? "Could not get a suggestion.");
      setNeedAccess(false);
      setResult(data as ExpressResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not get a suggestion.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        Write your own idea or opinion (English or Japanese). The AI will help
        you say <em>your</em> idea in natural English — it will not add new
        ideas.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={3}
        placeholder="e.g. 便利だけど信用しすぎるのは危ないと思う / I think AI is useful but we should check its answers"
        className="w-full text-[15px] border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300"
      />
      <button
        type="button"
        onClick={help}
        disabled={busy || !text.trim()}
        className="text-sm font-semibold px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
      >
        {busy ? "Working…" : "Help me say it in English"}
      </button>
      {needAccess && <AccessCodeForm compact onSuccess={help} />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
          {result.suggestion && (
            <div className="flex items-start gap-3">
              <p className="flex-1 text-[15px] text-gray-900">
                {result.suggestion}
              </p>
              <CopyButton text={result.suggestion} />
            </div>
          )}
          {result.note && (
            <p className="text-xs text-gray-500">{result.note}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function AdvicePage() {
  const {
    dataset,
    profile,
    researchContext,
    advice,
    setAdvice,
    chosenComparisons,
  } = useSession();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);
  const [tool, setTool] = useState<"english" | "gamma" | null>(null);

  // Built locally from the data; nothing is sent until the button is pressed.
  const request = useMemo(
    () =>
      dataset && profile
        ? buildAdviceRequest(
            dataset,
            profile,
            researchContext,
            chosenComparisons,
          )
        : null,
    [dataset, profile, researchContext, chosenComparisons],
  );
  const gamma = useMemo(
    () =>
      dataset && advice
        ? gammaPrompt(dataset, advice, researchContext, chosenComparisons)
        : "",
    [dataset, advice, researchContext, chosenComparisons],
  );

  if (!dataset || !profile || !request) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No survey data found. Please upload a CSV first.
          </p>
          <Link
            href="/"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Research Setup
          </Link>
        </div>
      </main>
    );
  }

  const ctx = request.context;
  const stale = advice !== null && advice.fingerprint !== request.fingerprint;
  // "cannot be evaluated" when the hypothesis does not match this survey (no AI request).
  const verdict = advice
    ? presentedVerdict(advice, researchFit(dataset, researchContext, advice))
    : "no hypothesis";

  async function getAdvice() {
    if (!request) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required")
        return setNeedAccess(true);
      if (!res.ok)
        throw new Error(
          data.error ?? "The AI could not answer. Please try again.",
        );
      setNeedAccess(false);
      setAdvice(data as AdviceResult);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The AI could not answer. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">
            AI Presentation Advice
          </h1>
          <p className="text-gray-500 text-sm">
            The AI reads your whole survey — every question, plus comparisons
            the app calculates automatically — and tells you what is interesting
            and what you could say. You decide what to use.
          </p>
        </header>

        <section className="bg-white border border-gray-200 rounded-xl px-5 py-4 text-sm space-y-1">
          <p>
            <span className="text-gray-400 inline-block w-36">
              Research question
            </span>
            {ctx.researchQuestion || (
              <span className="text-amber-700">
                Not set — the advice is better with a research question.
              </span>
            )}
          </p>
          {ctx.hypothesis && (
            <p>
              <span className="text-gray-400 inline-block w-36">
                Hypothesis
              </span>
              {ctx.hypothesis}
            </p>
          )}
          <p className="text-xs text-gray-400 pt-1">
            {profile.respondents} respondents · {request.questions.length}{" "}
            questions · {request.comparisons.length} comparisons calculated ·{" "}
            <Link href="/" className="text-blue-600 hover:text-blue-800">
              Edit research setup
            </Link>
          </p>
        </section>

        <section className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white p-6 flex flex-col sm:flex-row sm:items-center gap-4 shadow-sm">
          <div className="flex-1">
            <p className="text-lg font-semibold">
              {loading
                ? "Reading your whole survey…"
                : advice
                  ? stale
                    ? "Your data, question or chosen comparisons have changed"
                    : "Your advice is ready"
                  : "Get advice about your survey"}
            </p>
            <p className="text-sm text-blue-100">
              {loading
                ? "The AI reads everything carefully — this usually takes 1–2 minutes. Please keep this page open."
                : advice
                  ? stale
                    ? "Press the button for advice that matches your current data."
                    : "Read it below and copy what you want to use."
                  : "One click. No need to choose questions first."}
            </p>
          </div>
          <button
            type="button"
            onClick={getAdvice}
            disabled={loading}
            className="flex-shrink-0 inline-flex items-center justify-center gap-2 text-sm font-semibold px-5 py-3 rounded-xl bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-70 shadow"
          >
            {loading && (
              <span className="w-4 h-4 border-2 border-blue-200 border-t-blue-700 rounded-full animate-spin" />
            )}
            {loading ? "Working…" : advice ? "Get new advice" : "Get AI advice"}
          </button>
        </section>

        {needAccess && <AccessCodeForm onSuccess={getAdvice} />}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
            {error}{" "}
            <button
              type="button"
              onClick={getAdvice}
              className="font-medium underline"
            >
              Try again
            </button>
          </div>
        )}

        <ResearchFitWarning />

        {advice && (
          <>
            {advice.source === "mock" && (
              <p className="text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-block">
                Practice mode — an example made without AI (no cost)
              </p>
            )}

            {(advice.overview || advice.hypothesis.explanation) && (
              <section className="bg-white border border-gray-200 rounded-2xl p-6 space-y-3">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                  Overall
                </h2>
                {advice.overview && (
                  <p className="text-[16px] text-gray-900 leading-relaxed">
                    {advice.overview}
                  </p>
                )}
                {advice.hypothesis.verdict !== "no hypothesis" &&
                  advice.hypothesis.explanation && (
                    <p className="text-[15px] text-gray-700 leading-relaxed">
                      <span
                        className={`mr-2 text-xs font-semibold px-2 py-0.5 rounded-full ${VERDICT_STYLE[verdict] ?? "bg-gray-100"}`}
                      >
                        Hypothesis: {verdict}
                      </span>
                      {advice.hypothesis.explanation}
                    </p>
                  )}
              </section>
            )}

            <div className="space-y-6">
              {advice.findings.map((f, i) => (
                <FindingCard
                  key={i}
                  finding={f}
                  index={i}
                  dataset={dataset}
                  advice={advice}
                />
              ))}
            </div>

            <section className="bg-blue-50 border border-blue-200 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-blue-900">
                  Presentation Studio
                </p>
                <p className="text-sm text-blue-700">
                  Turn this advice into slides with real graphs and your
                  narration, edit them, and present them here.
                </p>
              </div>
              <Link
                href="/studio"
                className="flex-shrink-0 text-center bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-blue-700"
              >
                Open Presentation Studio →
              </Link>
            </section>

            <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-gray-900">
                Presentation tools (optional)
              </h2>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["english", "Help me say my idea in English"],
                    ["gamma", "Gamma / Felo slide prompt"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTool(tool === id ? null : id)}
                    className={`text-sm font-medium px-3 py-1.5 rounded-lg border ${
                      tool === id
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "bg-white border-gray-200 text-gray-700 hover:border-blue-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tool === "english" && <EnglishHelp />}
              {tool === "gamma" && (
                <div className="space-y-2">
                  <p className="text-sm bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-3 py-2">
                    <span className="font-semibold">
                      Recommended for finished presentations:
                    </span>{" "}
                    use{" "}
                    <Link href="/studio" className="underline">
                      Presentation Studio
                    </Link>{" "}
                    → “Generate Gamma / Felo Prompt”. It includes your edited
                    slides, your graphs as you chose them, and your narration as
                    speaker notes. This quick prompt below uses the AI advice
                    only.
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-gray-600">
                      Slide titles, key facts and exact chart data for Gamma or
                      Felo. It does not write your speech.
                    </p>
                    <CopyButton
                      text={gamma}
                      label="Copy prompt"
                      className="text-sm text-blue-600"
                    />
                  </div>
                  <textarea
                    readOnly
                    value={gamma}
                    className="w-full h-72 text-xs font-mono border border-gray-200 rounded-lg p-3 bg-gray-50"
                  />
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
