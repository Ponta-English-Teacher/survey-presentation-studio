"use client";

import { useState } from "react";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import type { CommentProgress } from "@/lib/presentation-builder/plan";
import type { PlanSlide, PresentationPlan } from "@/lib/presentation-builder/types";
import { hasCommentBox, needsComment } from "@/lib/presentation-builder/types";
import { SlideChart } from "./SlideEditor";

// ── Progress ──────────────────────────────────────────────────────────────────

export function CommentProgressBar({
  plan,
  progress,
  onJump,
}: {
  plan: PresentationPlan;
  progress: CommentProgress;
  onJump: (id: string) => void;
}) {
  const findingSlides = plan.slides.filter(needsComment);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="bg-white border border-gray-200 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-900">
          Your own comments: {progress.done} of {progress.total} findings slides
        </p>
        <div className="mt-1.5 h-2 rounded-full bg-gray-100 overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {findingSlides.map((s) => {
          const done = !!s.comment.trim();
          return (
            <button
              key={s.id}
              type="button"
              title={`${s.title}${done ? " — comment written" : " — no comment yet"}`}
              onClick={() => onJump(s.id)}
              className={`w-7 h-7 rounded-full text-xs font-bold border ${
                done ? "bg-emerald-500 border-emerald-500 text-white" : "bg-white border-gray-300 text-gray-400 hover:border-emerald-400"
              }`}
            >
              {done ? "✓" : plan.slides.indexOf(s) + 1}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-gray-400 sm:max-w-[9rem]">Your work is saved automatically, finished or not.</p>
    </div>
  );
}

// ── Slide list ────────────────────────────────────────────────────────────────

export interface AddOption {
  key: string;
  label: string;
  group: string;
  add: () => void;
}

const KIND_ICON: Record<PlanSlide["kind"], string> = { title: "T", question: "?", participants: "👥", finding: "📊", conclusion: "★" };

export function SlideList({
  plan,
  activeId,
  onSelect,
  onMove,
  onRemove,
  addOptions,
}: {
  plan: PresentationPlan;
  activeId: string;
  onSelect: (id: string) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  addOptions: AddOption[];
}) {
  const groups = [...new Set(addOptions.map((o) => o.group))];
  const btn = "w-5 h-6 rounded text-gray-400 hover:text-gray-800 hover:bg-gray-100 disabled:opacity-20 text-xs";
  return (
    <div className="space-y-3">
      <ol className="space-y-1.5">
        {plan.slides.map((s, i) => {
          const active = s.id === activeId;
          return (
            <li
              key={s.id}
              className={`group rounded-lg border px-2 py-2 flex items-center gap-1.5 cursor-pointer ${
                active ? "bg-blue-50 border-blue-300" : "bg-white border-gray-200 hover:border-blue-200"
              }`}
              onClick={() => onSelect(s.id)}
            >
              <span className="w-5 text-xs font-bold text-gray-400 text-right flex-shrink-0">{i + 1}</span>
              <span className="w-5 text-center text-sm flex-shrink-0" aria-hidden="true">
                {KIND_ICON[s.kind]}
              </span>
              <span className={`flex-1 min-w-0 text-[13px] leading-snug line-clamp-2 break-words ${active ? "font-semibold text-blue-900" : "text-gray-800"}`} title={s.title}>
                {s.title}
              </span>
              {needsComment(s) && (
                <span
                  className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${s.comment.trim() ? "bg-emerald-500" : "bg-gray-200"}`}
                  title={s.comment.trim() ? "Comment written" : "No comment yet"}
                />
              )}
              <span className="flex flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                <button type="button" className={btn} disabled={i === 0} onClick={() => onMove(s.id, -1)} aria-label={`Move slide ${i + 1} up`}>
                  ↑
                </button>
                <button type="button" className={btn} disabled={i === plan.slides.length - 1} onClick={() => onMove(s.id, 1)} aria-label={`Move slide ${i + 1} down`}>
                  ↓
                </button>
                <button type="button" className={`${btn} hover:text-red-600`} onClick={() => onRemove(s.id)} aria-label={`Remove slide ${i + 1}`}>
                  ✕
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      {addOptions.length > 0 && (
        <select
          value=""
          aria-label="Add a slide"
          onChange={(e) => addOptions.find((o) => o.key === e.target.value)?.add()}
          className="w-full text-sm border border-dashed border-blue-300 rounded-lg px-3 py-2 bg-white text-blue-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-300"
        >
          <option value="">+ Add a slide…</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {addOptions
                .filter((o) => o.group === g)
                .map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
}

// ── Preview ───────────────────────────────────────────────────────────────────

export function PlanPreview({ plan, evidenceFor }: { plan: PresentationPlan; evidenceFor: (ref: FindingRef) => SelectedFinding | null }) {
  const [notes, setNotes] = useState(true);
  return (
    <div className="space-y-4">
      <label className="inline-flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} className="accent-blue-600" />
        Show my speaking points under each slide
      </label>
      <ol className="space-y-6">
        {plan.slides.map((s, i) => {
          const chosen = s.points.filter((p) => p.selected);
          return (
            <li key={s.id} className="space-y-2">
              <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-6 pt-5 pb-2 flex items-baseline gap-3">
                  <span className="text-xs font-bold text-gray-300">{i + 1}</span>
                  <h3 className={`font-bold text-gray-900 ${s.kind === "title" ? "text-2xl" : "text-lg"}`}>{s.title}</h3>
                </div>
                <div className="px-6 pb-6">
                  {s.ref ? (
                    <SlideChart finding={evidenceFor(s.ref)} title={s.title} exportable={false} />
                  ) : (
                    <ul className={`space-y-1 ${s.kind === "title" ? "text-gray-500" : "text-gray-800 list-disc pl-5"}`}>
                      {s.content.filter((c) => c.trim()).map((c, k) => (
                        <li key={k}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              {notes && (chosen.length > 0 || hasCommentBox(s)) && (
                <div className="ml-4 border-l-2 border-blue-100 pl-4 space-y-1 text-sm">
                  {chosen.map((p) => (
                    <p key={p.id} className={p.kind === "interpretation" ? "text-violet-800" : "text-gray-700"}>
                      • {p.text}
                    </p>
                  ))}
                  {hasCommentBox(s) && (
                    <p className={s.comment.trim() ? "text-emerald-800 font-medium" : "text-gray-400 italic"}>
                      ★ {s.comment.trim() ? `My comment: ${s.comment.trim()}` : needsComment(s) ? "Your own comment is still to come." : "Optional final thought."}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ── Text outputs (speaking points, Gamma / Felo prompt) ──────────────────────

export function TextOutput({
  title,
  hint,
  text,
  fileName,
}: {
  title: string;
  hint: string;
  text: string;
  /** When set, a "Download .txt" button is shown. */
  fileName?: string;
}) {
  const [copied, setCopied] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName!;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-gray-50 border-b border-gray-200">
        <div>
          <p className="text-sm font-semibold text-gray-800">{title}</p>
          <p className="text-xs text-gray-500 mt-0.5">{hint}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                /* clipboard unavailable */
              }
            }}
            className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${copied ? "bg-green-100 text-green-700" : "bg-blue-600 text-white hover:bg-blue-700"}`}
          >
            {copied ? "Copied!" : "Copy"}
          </button>
          {fileName && (
            <button type="button" onClick={download} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-white">
              Download .txt
            </button>
          )}
        </div>
      </div>
      <textarea readOnly value={text} spellCheck={false} className="w-full h-96 px-5 py-4 text-xs font-mono text-gray-700 bg-white resize-y focus:outline-none" />
    </div>
  );
}
