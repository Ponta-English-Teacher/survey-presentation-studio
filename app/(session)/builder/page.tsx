"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import { buildSlideDrafts } from "@/lib/blueprint-builder";
import type { PresentationBlueprint } from "@/lib/blueprint";
import BlueprintView from "@/components/builder/BlueprintView";

export default function BuilderPage() {
  const {
    base,
    findings,
    allPivots,
    causeColumns,
    resultColumns,
    coachRec,
    recommendedOrder,
    researchContext,
    blueprint,
    setBlueprint,
  } = useSession();

  const router = useRouter();
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Guard: no CSV
  if (!base) {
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
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  if (!coachRec || recommendedOrder.length === 0) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No findings selected. Please complete the AI Coach step first.
          </p>
          <Link
            href="/coach"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← AI Coach
          </Link>
        </div>
      </main>
    );
  }

  const generate = useCallback(async () => {
    if (!base || !coachRec) return;
    setGenerating(true);
    setError(null);

    try {
      const orderedFindings = recommendedOrder.flatMap((id) => {
        const f = findings.find((f) => f.id === id);
        return f ? [f] : [];
      });

      const drafts = buildSlideDrafts(
        orderedFindings,
        base,
        allPivots,
        coachRec,
        researchContext,
        causeColumns
      );

      const res = await fetch("/api/build-blueprint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presentationStory: coachRec.presentationStory,
          hypothesis: researchContext.hypothesis,
          totalRespondents: base.totalRespondents,
          researchContext,
          causeColumns,
          resultColumns,
          slides: drafts,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unexpected error");

      setBlueprint(data as PresentationBlueprint);
      router.push("/review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setGenerating(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, findings, allPivots, coachRec, recommendedOrder, researchContext, causeColumns, resultColumns]);

  // Auto-generate if no cached blueprint
  useEffect(() => {
    if (!blueprint) {
      generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">
            Presentation Blueprint
          </h1>
          <p className="text-gray-500 text-sm">
            Review your slide plan, then copy the Gamma / Felo prompt to build
            your presentation.
          </p>
        </header>

        {generating && (
          <div className="bg-white border border-gray-200 rounded-xl p-10 flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-gray-700">
                Building your presentation blueprint…
              </p>
              <p className="text-xs text-gray-400">
                This usually takes 15–20 seconds.
              </p>
            </div>
          </div>
        )}

        {error && !generating && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
            <p className="text-sm text-red-700">{error}</p>
            <button
              onClick={generate}
              className="text-sm font-medium text-red-600 hover:text-red-800 transition-colors"
            >
              Try again →
            </button>
          </div>
        )}

        {blueprint && !generating && (
          <BlueprintView
            blueprint={blueprint}
            onRegenerate={generate}
            generating={generating}
          />
        )}
      </div>
    </main>
  );
}
