"use client";

import { useRef, useState } from "react";
import type { SelectedFinding } from "@/lib/explorer/findings";
import { analysisTable, comparisonTable } from "@/lib/explorer/exportData";
import type { EvidenceIndex } from "@/lib/presentation-coach/claims";
import { checkClaims } from "@/lib/presentation-coach/claims";
import type { ExpressResult } from "@/lib/presentation-builder/express";
import { moveItem } from "@/lib/presentation-builder/plan";
import type { PlanSlide, TalkingPoint } from "@/lib/presentation-builder/types";
import { GUIDING_QUESTIONS, hasCommentBox, needsComment } from "@/lib/presentation-builder/types";
import ExportableChart from "@/components/explorer/ExportableChart";
import QuestionResult, { BasisLine } from "@/components/explorer/QuestionResult";
import ComparisonView from "@/components/explorer/ComparisonView";
import AccessCodeForm from "@/components/AccessCodeForm";

// ── Chart (reuses the Data Explorer chart and its export buttons) ────────────

export function SlideChart({ finding, title, exportable = true }: { finding: SelectedFinding | null; title: string; exportable?: boolean }) {
  const e = finding?.evidence;
  if (!finding || !e) {
    return finding?.error ? <p className="text-sm text-red-600">This result can no longer be calculated: {finding.error}</p> : null;
  }
  const chart = e.kind === "individual" ? <QuestionResult analysis={e.analysis} /> : <ComparisonView comparison={e.comparison} smallGroups={e.smallGroups} />;
  if (!exportable) return chart;
  return e.kind === "individual" ? (
    <ExportableChart title={title} subtitle={<BasisLine basis={e.analysis.basis} />} table={analysisTable(e.analysis)}>
      {chart}
    </ExportableChart>
  ) : (
    <ExportableChart title={title} subtitle={<>{e.comparison.respondents} respondents in total</>} table={comparisonTable(e.comparison, e.smallGroups)}>
      {chart}
    </ExportableChart>
  );
}

// ── Talking points ────────────────────────────────────────────────────────────

function KindTag({ kind }: { kind: TalkingPoint["kind"] }) {
  return kind === "observation" ? (
    <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-100">Fact from the data</span>
  ) : (
    <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100">Possible explanation</span>
  );
}

function PointRow({
  point,
  index,
  count,
  evidence,
  showKind,
  onChange,
  onMove,
}: {
  point: TalkingPoint;
  showKind: boolean;
  index: number;
  count: number;
  evidence: EvidenceIndex | null;
  onChange: (p: TalkingPoint) => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(point.text);
  const edited = point.text !== point.original;
  // A gentle check of numbers the student typed — a warning, never a block.
  const numberWarning = edited && evidence ? checkClaims(point.text, evidence) : null;
  const btn = "w-6 h-6 rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 text-xs";

  return (
    <li className={`rounded-lg border px-3 py-2 flex gap-3 ${point.selected ? "bg-white border-blue-200" : "bg-gray-50 border-gray-100"}`}>
      <input
        type="checkbox"
        checked={point.selected}
        onChange={(e) => onChange({ ...point, selected: e.target.checked })}
        className="mt-1 h-4 w-4 accent-blue-600 flex-shrink-0"
        aria-label="Use this point"
      />
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {showKind && <KindTag kind={point.kind} />}
          {edited && <span className="text-[10px] font-semibold text-amber-700">edited</span>}
        </div>
        {editing ? (
          <div className="space-y-1.5">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
            <div className="flex gap-2">
              <button
                type="button"
                className="text-xs font-semibold px-2.5 py-1 rounded-md bg-blue-600 text-white"
                onClick={() => {
                  onChange({ ...point, text: draft.trim() || point.original });
                  setEditing(false);
                }}
              >
                Save
              </button>
              <button type="button" className="text-xs text-gray-500" onClick={() => (setDraft(point.text), setEditing(false))}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p className={`text-[15px] leading-relaxed ${point.selected ? "text-gray-900" : "text-gray-500"}`}>{point.text}</p>
        )}
        {numberWarning && (
          <p className="text-xs text-amber-700">Check the numbers: this point no longer matches the data on this slide.</p>
        )}
        {!editing && (
          <div className="flex gap-3">
            <button type="button" className="text-xs font-medium text-blue-600 hover:text-blue-800" onClick={() => (setDraft(point.text), setEditing(true))}>
              Edit
            </button>
            {edited && (
              <button type="button" className="text-xs font-medium text-gray-500 hover:text-gray-800" onClick={() => onChange({ ...point, text: point.original })}>
                Reset
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 flex-shrink-0">
        <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move point up">
          ↑
        </button>
        <button type="button" className={btn} disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move point down">
          ↓
        </button>
      </div>
    </li>
  );
}

// ── Own comment + English help ────────────────────────────────────────────────

function CommentBox({ slide, facts, onChange }: { slide: PlanSlide; facts: string[]; onChange: (comment: string) => void }) {
  const [question, setQuestion] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExpressResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previous, setPrevious] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const required = needsComment(slide);

  async function help() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/express-comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: slide.comment, slideTitle: slide.title, facts }),
      });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required") {
        setNeedAccess(true);
        return;
      }
      if (!res.ok) throw new Error(data.error ?? "Could not get a suggestion.");
      setNeedAccess(false);
      setResult(data as ExpressResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not get a suggestion.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border-2 border-dashed border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">
            Your own comment {required ? <span className="text-emerald-700">(your idea)</span> : <span className="text-gray-400 font-normal">(optional)</span>}
          </h3>
          <p className="text-xs text-gray-500">Write what YOU think — in English or Japanese. The coach will not write this for you.</p>
        </div>
        {slide.comment.trim() && <span className="text-xs font-semibold text-emerald-700 flex-shrink-0">✓ Written</span>}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {GUIDING_QUESTIONS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => {
              setQuestion(question === g ? null : g);
              ref.current?.focus();
            }}
            className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
              question === g ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-50"
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      <textarea
        ref={ref}
        value={slide.comment}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        maxLength={1000}
        placeholder={question ?? "e.g. I was surprised that … / I expected … because … / I would like to find out …"}
        className="w-full text-[15px] bg-white border border-emerald-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-300"
      />

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={help}
          disabled={loading || !slide.comment.trim()}
          className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          {loading && <span className="w-3.5 h-3.5 border-2 border-emerald-200 border-t-white rounded-full animate-spin" />}
          Help Me Express This in English
        </button>
        {previous !== null && (
          <button type="button" className="text-xs font-medium text-gray-500 hover:text-gray-800" onClick={() => (onChange(previous), setPrevious(null))}>
            Undo — go back to my version
          </button>
        )}
      </div>

      {needAccess && <AccessCodeForm compact onSuccess={help} />}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {result && (
        <div className="rounded-lg bg-white border border-emerald-200 p-3 space-y-2">
          {result.suggestion ? (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Suggested English — your idea, in natural English</p>
              <p className="text-[15px] text-gray-900 leading-relaxed">{result.suggestion}</p>
            </>
          ) : null}
          {result.note && <p className="text-xs text-gray-500">{result.note}</p>}
          {result.suggestion && !result.opinionMarked && (
            <p className="text-xs text-amber-700">Tip: start with “I think …” or “I was surprised that …” so the audience knows this is your opinion.</p>
          )}
          <div className="flex gap-2 pt-1">
            {result.suggestion && (
              <button
                type="button"
                className="text-xs font-semibold px-3 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                onClick={() => {
                  setPrevious(slide.comment);
                  onChange(result.suggestion!);
                  setResult(null);
                  ref.current?.focus();
                }}
              >
                Use this (you can still edit it)
              </button>
            )}
            <button type="button" className="text-xs font-medium px-3 py-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50" onClick={() => setResult(null)}>
              Keep my version
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// ── Slide editor ──────────────────────────────────────────────────────────────

const KIND_NAME: Record<PlanSlide["kind"], string> = {
  title: "Title slide",
  question: "Research question",
  participants: "Participants",
  finding: "Findings slide",
  conclusion: "Conclusion",
};

export default function SlideEditor({
  slide,
  number,
  finding,
  evidence,
  onChange,
}: {
  slide: PlanSlide;
  number: number;
  finding: SelectedFinding | null;
  evidence: EvidenceIndex | null;
  onChange: (s: PlanSlide) => void;
}) {
  const setPoints = (points: TalkingPoint[]) => onChange({ ...slide, points });
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">
          Slide {number} · {KIND_NAME[slide.kind]}
        </p>
        <input
          value={slide.title}
          onChange={(e) => onChange({ ...slide, title: e.target.value })}
          aria-label="Slide title"
          className="w-full text-xl font-bold text-gray-900 bg-transparent border-b border-transparent hover:border-gray-200 focus:border-blue-400 focus:outline-none py-1"
        />
      </div>

      {slide.ref ? (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <SlideChart finding={finding} title={slide.title} />
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-gray-600">Text on the slide (one line each)</span>
          <textarea
            value={slide.content.join("\n")}
            onChange={(e) => onChange({ ...slide, content: e.target.value.split("\n") })}
            rows={Math.max(2, slide.content.length + 1)}
            className="w-full text-sm bg-white border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
        </label>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-900">Suggested structure</h3>
        <ol className="flex flex-wrap gap-2">
          {slide.structure.map((step, i) => (
            <li key={i} className="text-xs text-gray-700 bg-blue-50 border border-blue-100 rounded-full px-3 py-1">
              <span className="font-bold text-blue-600 mr-1">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      {slide.points.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-gray-900">
              What you can say{" "}
              <span className="font-normal text-gray-500">
                — tick the points you want to use ({slide.points.filter((p) => p.selected).length} of {slide.points.length})
              </span>
            </h3>
            {slide.pointsSource === "practice" && <span className="text-[11px] text-amber-700 flex-shrink-0">Practice coach</span>}
          </div>
          <ul className="space-y-2">
            {slide.points.map((p, i) => (
              <PointRow
                key={p.id}
                point={p}
                index={i}
                count={slide.points.length}
                evidence={evidence}
                showKind={!!slide.ref || slide.kind === "conclusion"}
                onChange={(np) => setPoints(slide.points.map((x) => (x.id === p.id ? np : x)))}
                onMove={(d) => setPoints(moveItem(slide.points, i, d))}
              />
            ))}
          </ul>
        </section>
      )}

      {hasCommentBox(slide) && <CommentBox slide={slide} facts={finding?.facts ?? slide.content} onChange={(comment) => onChange({ ...slide, comment })} />}
    </div>
  );
}
