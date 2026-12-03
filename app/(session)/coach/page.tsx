"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import { buildCoachRequest } from "@/lib/presentation-coach/evidence";
import type { CoachAdvice } from "@/lib/presentation-coach/types";
import {
  ComparisonsSection,
  RecommendedSection,
  SectionHeader,
  StorySection,
  WhatWeCanSaySection,
} from "@/components/coach/CoachSections";
import AccessCodeForm from "@/components/AccessCodeForm";

type Tab = "recommended" | "say" | "compare" | "story";

const TABS: { id: Tab; letter: string; label: string; hint: string }[] = [
  { id: "recommended", letter: "A", label: "Recommended Findings", hint: "Results worth presenting — ordinary counts and percentages included." },
  { id: "say", letter: "B", label: "What We Can Say", hint: "Several things you can say about each selected result." },
  { id: "compare", letter: "C", label: "Suggested Comparisons", hint: "Optional. Two-question comparisons that fit your questionnaire." },
  { id: "story", letter: "D", label: "Presentation Story", hint: "A suggested order. Accept it, or reorder, add and remove as you like." },
];

export default function CoachPage() {
  const {
    profile,
    dataset,
    researchContext,
    selectedFindings,
    coachAdvice,
    setCoachAdvice,
    addFinding,
    removeFinding,
    moveFinding,
    setFindingOrder,
  } = useSession();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);
  // null = not chosen yet: default depends on selections, which load from storage after the first render.
  const [chosenTab, setTab] = useState<Tab | null>(null);

  // The exact evidence the coach will receive (built locally; nothing is sent until the button is pressed).
  const request = useMemo(
    () => (profile ? buildCoachRequest(profile, selectedFindings, researchContext) : null),
    [profile, selectedFindings, researchContext]
  );

  if (!profile || !dataset || !request) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">No survey data found. Please upload a CSV first.</p>
          <Link href="/" className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800">
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  const tab: Tab = chosenTab ?? (selectedFindings.length > 0 ? "say" : "recommended");
  const stale = coachAdvice !== null && coachAdvice.fingerprint !== request.fingerprint;
  const selectedIds = new Set(selectedFindings.map((f) => f.id));
  const ctx = request.context;

  async function askCoach() {
    if (!request) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/presentation-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required") {
        setNeedAccess(true);
        return;
      }
      if (!res.ok) throw new Error(data.error ?? "The coach could not answer.");
      setNeedAccess(false);
      setCoachAdvice(data as CoachAdvice);
      setTab(request.findings.length > 0 ? "say" : "recommended");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The coach could not answer.");
    } finally {
      setLoading(false);
    }
  }

  const counts: Record<Tab, number | null> = coachAdvice
    ? {
        recommended: coachAdvice.recommended.length,
        say: selectedFindings.length,
        compare: coachAdvice.comparisons.length,
        story: coachAdvice.story.steps.length,
      }
    : { recommended: null, say: null, compare: null, story: null };
  const active = TABS.find((t) => t.id === tab)!;

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">AI Presentation Coach</h1>
          <p className="text-gray-500 text-sm">
            Get ideas for what you can say about your survey results. The coach only uses the exact numbers from your data,
            and every choice stays yours.
          </p>
        </header>

        {/* Research context + what will be sent */}
        <section className="bg-white border border-gray-200 rounded-xl p-5 grid gap-4 sm:grid-cols-[1fr_auto]">
          <dl className="space-y-1.5 text-sm min-w-0">
            <div className="flex gap-2">
              <dt className="text-gray-400 w-28 flex-shrink-0">Topic</dt>
              <dd className="text-gray-900 font-medium min-w-0">{ctx.topic || <span className="text-gray-400 font-normal">Not set</span>}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-gray-400 w-28 flex-shrink-0">Research question</dt>
              <dd className="text-gray-900 min-w-0">{ctx.researchQuestion || <span className="text-gray-400">Not set</span>}</dd>
            </div>
            {ctx.hypothesis && (
              <div className="flex gap-2">
                <dt className="text-gray-400 w-28 flex-shrink-0">Hypothesis</dt>
                <dd className="text-gray-700 min-w-0">{ctx.hypothesis}</dd>
              </div>
            )}
            <p className="pt-1">
              <Link href="/" className="text-xs font-medium text-blue-600 hover:text-blue-800">
                Edit in Research Setup
              </Link>
            </p>
          </dl>
          <div className="sm:text-right sm:border-l sm:border-gray-100 sm:pl-5 space-y-1">
            <p className="text-3xl font-bold text-blue-700 leading-none">{selectedFindings.length}</p>
            <p className="text-xs text-gray-500">selected result{selectedFindings.length === 1 ? "" : "s"}</p>
            <p className="text-xs text-gray-400">
              {request.questions.length} questions · {request.respondents} respondents
            </p>
            <Link href="/findings" className="text-xs font-medium text-blue-600 hover:text-blue-800">
              Open Data Explorer
            </Link>
          </div>
        </section>

        {/* Ask button */}
        <section className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white p-6 flex flex-col sm:flex-row sm:items-center gap-4 shadow-sm">
          <div className="flex-1 space-y-1">
            <p className="text-lg font-semibold">
              {coachAdvice ? (stale ? "Your selections have changed" : "Your coach's advice is ready") : "Ready when you are"}
            </p>
            <p className="text-sm text-blue-100">
              {coachAdvice
                ? stale
                  ? "Ask again so the advice matches your current results."
                  : "Read the advice below. You can ask again at any time."
                : selectedFindings.length === 0
                ? "You haven't selected any results yet — the coach will recommend some."
                : "The coach will suggest what to say about each result and an order for your presentation."}
            </p>
          </div>
          <button
            type="button"
            onClick={askCoach}
            disabled={loading}
            className="flex-shrink-0 inline-flex items-center justify-center gap-2 text-sm font-semibold px-5 py-3 rounded-xl bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-70 shadow"
          >
            {loading && <span className="w-4 h-4 border-2 border-blue-200 border-t-blue-700 rounded-full animate-spin" />}
            {loading ? "The coach is thinking…" : coachAdvice ? "Ask the coach again" : "Ask the AI Coach"}
          </button>
        </section>

        {needAccess && <AccessCodeForm onSuccess={askCoach} />}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
            {error}{" "}
            <button type="button" onClick={askCoach} className="font-medium underline">
              Try again
            </button>
          </div>
        )}

        {coachAdvice && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {coachAdvice.source === "mock" && (
                <span className="text-[11px] font-semibold px-2 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  Practice mode — example advice generated without AI (no cost)
                </span>
              )}
              {coachAdvice.removedStatements > 0 && (
                <span className="text-[11px] font-medium px-2 py-1 rounded-full bg-gray-100 text-gray-600">
                  {coachAdvice.removedStatements} AI sentence{coachAdvice.removedStatements === 1 ? " was" : "s were"} left out
                  because {coachAdvice.removedStatements === 1 ? "it" : "they"} did not match your data
                </span>
              )}
            </div>

            {coachAdvice.overview && (
              <p className="text-[15px] text-gray-800 leading-relaxed bg-white border border-gray-200 rounded-xl px-5 py-4">
                {coachAdvice.overview}
              </p>
            )}

            <div role="tablist" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`text-left rounded-xl border px-3 py-2.5 transition-colors ${
                    tab === t.id ? "bg-blue-600 border-blue-600 text-white shadow-sm" : "bg-white border-gray-200 text-gray-700 hover:border-blue-300"
                  }`}
                >
                  <span className={`text-[11px] font-bold ${tab === t.id ? "text-blue-100" : "text-blue-600"}`}>{t.letter}</span>
                  <span className="block text-sm font-semibold leading-tight">
                    {t.label}
                    {counts[t.id] !== null && <span className="font-normal opacity-70"> ({counts[t.id]})</span>}
                  </span>
                </button>
              ))}
            </div>

            <section role="tabpanel" className="space-y-4">
              <SectionHeader letter={active.letter} title={active.label} hint={active.hint} />
              {tab === "recommended" && (
                <RecommendedSection advice={coachAdvice} selectedIds={selectedIds} onAdd={addFinding} onRemove={removeFinding} />
              )}
              {tab === "say" && <WhatWeCanSaySection advice={coachAdvice} selected={selectedFindings} />}
              {tab === "compare" && (
                <ComparisonsSection
                  advice={coachAdvice}
                  dataset={dataset}
                  selectedIds={selectedIds}
                  onAdd={addFinding}
                  onRemove={removeFinding}
                />
              )}
              {tab === "story" && (
                <StorySection
                  advice={coachAdvice}
                  selected={selectedFindings}
                  onUseStory={setFindingOrder}
                  onMove={moveFinding}
                  onRemove={removeFinding}
                />
              )}
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4">
              <p className="text-xs text-gray-500">Next: turn these results, in this order, into slides with your own comments.</p>
              <Link
                href="/builder"
                className="text-sm font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Continue to Presentation Builder →
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
