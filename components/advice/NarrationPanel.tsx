"use client";

import { useState } from "react";
import { useSession } from "@/components/shell/SessionProvider";
import AccessCodeForm from "@/components/AccessCodeForm";
import { findingContext, MAX_NARRATION_COMMENT, type NarrationFeedback, type NarrationRequest, type NarrationWork } from "@/lib/advice/narration";
import type { AdviceFinding } from "@/lib/advice/types";
import { CopyButton } from "./AdviceView";

const EMPTY: NarrationWork = { comment: "", feedback: null, narration: "" };

/**
 * "Develop Your Narration" inside one finding: the student writes their own
 * idea, gets one AI response (feedback, better English, suggested narration),
 * then edits and copies the narration freely — editing and copying never call the AI.
 */
export default function NarrationPanel({ finding, index }: { finding: AdviceFinding; index: number }) {
  const { narrations, setNarration, researchContext } = useSession();
  const key = String(index);
  const work = narrations[key] ?? EMPTY;
  const [open, setOpen] = useState(work.comment !== "" || work.narration !== "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);

  const update = (patch: Partial<NarrationWork>) => setNarration(key, { ...work, ...patch });
  const edited = work.feedback !== null && work.narration.trim() !== "" && work.narration.trim() !== work.feedback.narration.trim();

  async function getFeedback() {
    setBusy(true);
    setError(null);
    const body: NarrationRequest = {
      context: { topic: researchContext.topic ?? "", researchQuestion: researchContext.researchQuestion ?? "", hypothesis: researchContext.hypothesis ?? "" },
      finding: findingContext(finding),
      comment: work.comment,
      ...(edited ? { draft: work.narration } : {}),
    };
    try {
      const res = await fetch("/api/narration-feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required") return setNeedAccess(true);
      if (!res.ok) throw new Error(data.error ?? "The AI could not answer. Please try again.");
      setNeedAccess(false);
      const fb = data as NarrationFeedback;
      setNarration(key, { comment: work.comment, feedback: fb, narration: fb.narration });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The AI could not answer. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-emerald-200 bg-emerald-50/40">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        <span className="text-emerald-700">{open ? "▾" : "▸"}</span>
        <span className="text-sm font-semibold text-gray-900">Develop Your Narration</span>
        {work.narration && <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Narration saved</span>}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4">
          <div className="space-y-2">
            <label className="block text-sm text-gray-700" htmlFor={`comment-${index}`}>
              What would you like to say about this finding? Write your own ideas in English or Japanese.
            </label>
            <textarea
              id={`comment-${index}`}
              value={work.comment}
              onChange={(e) => update({ comment: e.target.value })}
              maxLength={MAX_NARRATION_COMMENT}
              rows={3}
              placeholder="e.g. 頻繁に使う人ほどAIを信頼している気がする / I think students who use AI often trusts it more"
              className="w-full text-[15px] border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-300"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={getFeedback}
                disabled={busy || !work.comment.trim()}
                className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                {busy && <span className="w-3.5 h-3.5 border-2 border-emerald-200 border-t-white rounded-full animate-spin" />}
                {busy ? "Reading your idea…" : work.feedback ? "Get AI Feedback again" : "Get AI Feedback"}
              </button>
              {busy && <span className="text-xs text-gray-500">This usually takes 20–60 seconds.</span>}
              {!busy && edited && <span className="text-xs text-gray-500">The AI will also read your edited narration.</span>}
            </div>
          </div>

          {needAccess && <AccessCodeForm compact onSuccess={getFeedback} />}
          {error && <p className="text-sm text-red-600">{error}</p>}

          {work.feedback && (
            <div className="space-y-3">
              {work.feedback.source === "mock" && (
                <p className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-block">
                  Practice mode — an example made without AI (no cost)
                </p>
              )}
              {work.feedback.feedback && (
                <div className="rounded-lg bg-white border border-gray-200 px-4 py-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-700 mb-1">Feedback on your idea</h4>
                  <p className="text-[15px] text-gray-800 leading-relaxed">{work.feedback.feedback}</p>
                </div>
              )}
              {work.feedback.betterEnglish && (
                <div className="rounded-lg bg-white border border-gray-200 px-4 py-3">
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Better English</h4>
                    <CopyButton text={work.feedback.betterEnglish} />
                  </div>
                  <p className="text-[15px] text-gray-900 leading-relaxed">“{work.feedback.betterEnglish}”</p>
                </div>
              )}
            </div>
          )}

          {(work.feedback || work.narration) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Suggested narration — edit it freely</h4>
                <CopyButton text={work.narration} label="Copy Narration" className="text-sm text-emerald-700 font-semibold" />
              </div>
              <textarea
                value={work.narration}
                onChange={(e) => update({ narration: e.target.value })}
                rows={6}
                className="w-full text-[15px] leading-relaxed border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-300"
              />
              <p className="text-xs text-gray-500">
                Change anything and add your own comments. Then copy it into the speaker notes of this slide in PowerPoint.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
