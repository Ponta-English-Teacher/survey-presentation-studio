"use client";

import { useState } from "react";
import type { SurveyDataset } from "@/lib/engine";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import { buildFinding, findingId } from "@/lib/explorer/findings";
import { followsStory, storyOrder } from "@/lib/presentation-coach/advice";
import type { CoachAdvice, CoachStatement } from "@/lib/presentation-coach/types";
import ComparisonView from "@/components/explorer/ComparisonView";
import QuestionResult from "@/components/explorer/QuestionResult";

// ── Small pieces ──────────────────────────────────────────────────────────────

function AddToggle({ added, onAdd, onRemove }: { added: boolean; onAdd: () => void; onRemove: () => void }) {
  return added ? (
    <button
      type="button"
      onClick={onRemove}
      title="Remove from your presentation"
      className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
    >
      ✓ In presentation
    </button>
  ) : (
    <button
      type="button"
      onClick={onAdd}
      className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
    >
      + Add
    </button>
  );
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="text-xs font-medium text-gray-400 hover:text-blue-700"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

function KindPill({ kind }: { kind: CoachStatement["kind"] }) {
  return kind === "observation" ? (
    <span className="inline-block text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-100">
      What the data shows
    </span>
  ) : (
    <span className="inline-block text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100">
      Possible meaning
    </span>
  );
}

export function SectionHeader({ letter, title, hint }: { letter: string; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-7 h-7 rounded-lg bg-blue-600 text-white text-sm font-bold flex items-center justify-center flex-shrink-0">
        {letter}
      </span>
      <div>
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        <p className="text-sm text-gray-500">{hint}</p>
      </div>
    </div>
  );
}

// ── A. Recommended findings ───────────────────────────────────────────────────

export function RecommendedSection({
  advice,
  selectedIds,
  onAdd,
  onRemove,
}: {
  advice: CoachAdvice;
  selectedIds: Set<string>;
  onAdd: (ref: FindingRef) => void;
  onRemove: (id: string) => void;
}) {
  if (advice.recommended.length === 0) return <p className="text-sm text-gray-500">No recommendations this time.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {advice.recommended.map((r) => {
        const ref: FindingRef = { kind: "individual", question: r.header };
        const id = findingId(ref);
        return (
          <li key={r.questionId} className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm font-semibold text-gray-900 leading-snug">{r.header}</h3>
              <AddToggle added={selectedIds.has(id)} onAdd={() => onAdd(ref)} onRemove={() => onRemove(id)} />
            </div>
            {r.keyEvidence && (
              <p className="text-sm font-medium text-blue-800 bg-blue-50 rounded-lg px-3 py-1.5">{r.keyEvidence}</p>
            )}
            {r.reason && <p className="text-sm text-gray-600 leading-snug">{r.reason}</p>}
          </li>
        );
      })}
    </ul>
  );
}

// ── B. What we can say ────────────────────────────────────────────────────────

export function WhatWeCanSaySection({ advice, selected }: { advice: CoachAdvice; selected: SelectedFinding[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const pointsById = new Map(advice.talkingPoints.map((t) => [t.findingId, t]));
  if (selected.length === 0) {
    return (
      <p className="text-sm text-gray-500 bg-white border border-dashed border-gray-300 rounded-xl p-5">
        Add some results (from the recommendations or the Data Explorer), then ask the coach again to get talking points.
      </p>
    );
  }
  return (
    <ol className="space-y-4">
      {selected.map((f, i) => {
        const points = pointsById.get(f.id);
        const open = openId === f.id;
        const all = points?.statements.map((s) => s.text).join(" ") ?? "";
        return (
          <li key={f.id} className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
            <div className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                  {f.ref.kind === "individual" ? "Individual result" : "Comparison"}
                </p>
                <h3 className="text-sm font-semibold text-gray-900 leading-snug">{f.title}</h3>
              </div>
              {points && points.statements.length > 0 && <CopyButton text={all} label="Copy all" />}
            </div>

            {points && points.statements.length > 0 ? (
              <ul className="space-y-2">
                {points.statements.map((s, k) => (
                  <li
                    key={k}
                    className={`rounded-lg px-3 py-2 border ${
                      s.kind === "observation" ? "bg-white border-gray-100" : "bg-violet-50/40 border-violet-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <KindPill kind={s.kind} />
                      <CopyButton text={s.text} />
                    </div>
                    <p className="text-[15px] text-gray-800 leading-relaxed">{s.text}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                You added this after the coach answered. Press “Ask the coach again” to get talking points for it.
              </p>
            )}

            <button
              type="button"
              className="text-xs font-medium text-blue-600 hover:text-blue-800"
              onClick={() => setOpenId(open ? null : f.id)}
            >
              {open ? "Hide the exact numbers" : "Show the exact numbers"}
            </button>
            {open && (
              <div className="space-y-3 border-t border-gray-100 pt-3">
                <ul className="text-sm text-gray-700 space-y-0.5 list-disc pl-5">
                  {f.facts.map((fact, k) => (
                    <li key={k}>{fact}</li>
                  ))}
                </ul>
                {f.evidence?.kind === "individual" && <QuestionResult analysis={f.evidence.analysis} />}
                {f.evidence?.kind === "comparison" && (
                  <ComparisonView comparison={f.evidence.comparison} smallGroups={f.evidence.smallGroups} />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ── C. Suggested comparisons ──────────────────────────────────────────────────

export function ComparisonsSection({
  advice,
  dataset,
  selectedIds,
  onAdd,
  onRemove,
}: {
  advice: CoachAdvice;
  dataset: SurveyDataset;
  selectedIds: Set<string>;
  onAdd: (ref: FindingRef) => void;
  onRemove: (id: string) => void;
}) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  if (advice.comparisons.length === 0) {
    return (
      <p className="text-sm text-gray-600 bg-white border border-gray-200 rounded-xl p-5">
        No extra comparisons needed — your individual results already make a good presentation.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {advice.comparisons.map((c) => {
        const ref: FindingRef = { kind: "comparison", group: c.group, target: c.target };
        const id = findingId(ref);
        const open = previewId === id;
        // Calculated by the analysis engine, only when the student asks to see it.
        const preview = open ? buildFinding(dataset, ref) : null;
        return (
          <li key={id} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-semibold text-gray-900 leading-snug">
                  “{c.target}” <span className="font-normal text-gray-500">by</span> “{c.group}”
                </h3>
                {c.reason && <p className="text-sm text-gray-600 leading-snug">{c.reason}</p>}
              </div>
              <AddToggle added={selectedIds.has(id)} onAdd={() => onAdd(ref)} onRemove={() => onRemove(id)} />
            </div>
            <button
              type="button"
              className="text-xs font-medium text-blue-600 hover:text-blue-800"
              onClick={() => setPreviewId(open ? null : id)}
            >
              {open ? "Hide result" : "Show result"}
            </button>
            {preview?.evidence?.kind === "comparison" && (
              <ComparisonView comparison={preview.evidence.comparison} smallGroups={preview.evidence.smallGroups} />
            )}
            {preview?.error && <p className="text-sm text-red-600">{preview.error}</p>}
          </li>
        );
      })}
    </ul>
  );
}

// ── D. Story ──────────────────────────────────────────────────────────────────

export function StorySection({
  advice,
  selected,
  onUseStory,
  onMove,
  onRemove,
}: {
  advice: CoachAdvice;
  selected: SelectedFinding[];
  onUseStory: (refs: FindingRef[]) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
}) {
  const { steps, summary } = advice.story;
  const stepById = new Map(steps.map((s) => [s.findingId, s]));
  const currentIds = selected.map((f) => f.id);
  const matches = followsStory(steps, currentIds);
  const btn =
    "w-7 h-7 rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 disabled:hover:bg-white text-sm";

  return (
    <div className="space-y-4">
      {summary && (
        <p className="text-[15px] text-blue-950 leading-relaxed bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-100 rounded-xl px-5 py-4">
          {summary}
        </p>
      )}

      {steps.length > 0 && !matches && (
        <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-3">
          <p className="text-sm font-semibold text-gray-900">The coach suggests this order</p>
          <ol className="space-y-1.5">
            {steps.map((s, i) => (
              <li key={s.findingId} className="flex items-start gap-2 text-sm">
                <span className="text-blue-600 font-bold w-5 flex-shrink-0">{i + 1}.</span>
                <span className="min-w-0">
                  <span className="font-medium text-gray-900">{s.title}</span>
                  {s.role && <span className="text-gray-500"> — {s.role}</span>}
                  {!currentIds.includes(s.findingId) && (
                    <span className="ml-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5">new</span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => onUseStory(storyOrder(steps, selected.map((f) => f.ref)))}
            className="text-sm font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
          >
            Use this order
          </button>
          <p className="text-xs text-gray-400">Nothing you selected is removed; anything not in the story stays at the end.</p>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold text-gray-900">
          Your presentation order{" "}
          <span className="font-normal text-gray-500">
            ({selected.length} result{selected.length === 1 ? "" : "s"}
            {matches ? " · follows the coach's story" : ""})
          </span>
        </p>
        {selected.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white border border-dashed border-gray-300 rounded-xl p-5">
            Nothing selected yet. Use “Use this order” above, or add results from the recommendations.
          </p>
        ) : (
          <ol className="space-y-2">
            {selected.map((f, i) => {
              const step = stepById.get(f.id);
              return (
                <li key={f.id} className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    {step?.role && (
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">{step.role}</p>
                    )}
                    <p className="text-sm font-semibold text-gray-900 leading-snug">{f.title}</p>
                    {step?.note && <p className="text-sm text-gray-500 leading-snug mt-0.5">{step.note}</p>}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button type="button" className={btn} disabled={i === 0} onClick={() => onMove(f.id, -1)} aria-label="Move up">
                      ↑
                    </button>
                    <button
                      type="button"
                      className={btn}
                      disabled={i === selected.length - 1}
                      onClick={() => onMove(f.id, 1)}
                      aria-label="Move down"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="ml-1 text-xs font-medium text-red-600 hover:text-red-800 px-2"
                      onClick={() => onRemove(f.id)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
