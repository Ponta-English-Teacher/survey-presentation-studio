"use client";

import { useMemo, useState } from "react";
import type { SurveyDataset, SurveyProfile } from "@/lib/engine";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import { buildFinding, canGroupBy, findingId, TYPE_LABELS } from "@/lib/explorer/findings";
import QuestionResult, { BasisLine, TypeBadge } from "./QuestionResult";
import ComparisonView from "./ComparisonView";
import ExportableChart from "./ExportableChart";
import { analysisTable, comparisonTable } from "@/lib/explorer/exportData";

// ── Shared ────────────────────────────────────────────────────────────────────

export function AddButton({ added, onAdd, onRemove }: { added: boolean; onAdd: () => void; onRemove: () => void }) {
  return added ? (
    <button
      type="button"
      onClick={onRemove}
      className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
      title="Remove from your presentation"
    >
      ✓ Added
    </button>
  ) : (
    <button
      type="button"
      onClick={onAdd}
      className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
    >
      + Add to presentation
    </button>
  );
}

interface SelectionProps {
  selected: SelectedFinding[];
  onAdd: (ref: FindingRef) => void;
  onRemove: (id: string) => void;
}

// ── Individual Results ────────────────────────────────────────────────────────

export function IndividualResultsTab({ profile, selected, onAdd, onRemove }: { profile: SurveyProfile } & SelectionProps) {
  const ids = new Set(selected.map((f) => f.id));
  const substantive = profile.questions.filter((q) => q.question.type !== "metadata");
  const metadata = profile.questions.filter((q) => q.question.type === "metadata");

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Every question in your survey, with counts and percentages. These results on their own are enough for a good
        presentation — add the ones that help you answer your research question.
      </p>
      {substantive.map((a, i) => {
        const ref: FindingRef = { kind: "individual", question: a.question.header };
        const id = findingId(ref);
        return (
          <article key={a.question.id} className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-semibold text-gray-900 leading-snug">
                  <span className="text-gray-400 mr-1.5">Q{i + 1}.</span>
                  {a.question.header}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <TypeBadge type={a.question.type} />
                  <BasisLine basis={a.basis} />
                </div>
              </div>
              <AddButton added={ids.has(id)} onAdd={() => onAdd(ref)} onRemove={() => onRemove(id)} />
            </div>
            <ExportableChart
              title={a.question.header}
              subtitle={<BasisLine basis={a.basis} />}
              table={analysisTable(a)}
            >
              <QuestionResult analysis={a} />
            </ExportableChart>
          </article>
        );
      })}
      {metadata.length > 0 && (
        <p className="text-xs text-gray-400">
          Not shown (not survey questions): {metadata.map((m) => m.question.header).join(", ")}. If one of these is a
          real question, change its type in Research Setup.
        </p>
      )}
    </div>
  );
}

// ── Compare Questions ─────────────────────────────────────────────────────────

const selectClass =
  "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-300";

export function CompareTab({ dataset, selected, onAdd, onRemove }: { dataset: SurveyDataset } & SelectionProps) {
  const groupable = dataset.questions.filter((q) => canGroupBy(q.type));
  const targets = dataset.questions.filter((q) => q.type !== "metadata");
  const [groupId, setGroupId] = useState<string>(groupable[0]?.id ?? "");
  const [targetId, setTargetId] = useState<string>("");

  const group = dataset.questions.find((q) => q.id === groupId && canGroupBy(q.type));
  const target = dataset.questions.find((q) => q.id === targetId && q.type !== "metadata");

  const result = useMemo(
    () => (group && target && group.id !== target.id ? buildFinding(dataset, { kind: "comparison", group: group.header, target: target.header }) : null),
    [dataset, group, target]
  );
  const ids = new Set(selected.map((f) => f.id));

  if (groupable.length === 0) {
    return (
      <p className="text-sm text-gray-500 bg-white border border-gray-200 rounded-xl p-5">
        None of your questions can be used for grouping. Grouping needs a single-choice or scale question (for example,
        gender or year). You can change question types in Research Setup.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        <span className="font-medium text-gray-700">Optional.</span> Pick two questions to see how different groups
        answered — for example, answers by gender. Small or no differences are results too.
      </p>
      <div className="bg-white border border-gray-200 rounded-xl p-5 grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <label className="space-y-1 block">
          <span className="text-xs font-semibold text-gray-600">1. Split respondents into groups by…</span>
          <select className={selectClass} value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Grouping question">
            {groupable.map((q) => (
              <option key={q.id} value={q.id}>
                {q.header}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="text-xs font-medium text-blue-600 hover:text-blue-800 disabled:text-gray-300 sm:mb-2.5"
          disabled={!target || !canGroupBy(target.type)}
          onClick={() => {
            if (!target || !group) return;
            setGroupId(target.id);
            setTargetId(group.id);
          }}
          title="Swap the two questions"
        >
          ⇄ Swap
        </button>
        <label className="space-y-1 block">
          <span className="text-xs font-semibold text-gray-600">2. …and look at their answers to</span>
          <select className={selectClass} value={targetId} onChange={(e) => setTargetId(e.target.value)} aria-label="Question to analyze">
            <option value="">Choose a question…</option>
            {targets
              .filter((q) => q.id !== groupId)
              .map((q) => (
                <option key={q.id} value={q.id}>
                  {q.header} ({TYPE_LABELS[q.type]})
                </option>
              ))}
          </select>
        </label>
      </div>

      {result && result.evidence?.kind === "comparison" && (
        <article className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-semibold text-gray-900 leading-snug min-w-0">
              {result.ref.kind === "comparison" && (
                <>
                  “{result.ref.target}” <span className="font-normal text-gray-500">by</span> “{result.ref.group}”
                </>
              )}
            </h3>
            <AddButton added={ids.has(result.id)} onAdd={() => onAdd(result.ref)} onRemove={() => onRemove(result.id)} />
          </div>
          <ExportableChart
            title={`${result.evidence.comparison.target.header} — by ${result.evidence.comparison.group.header}`}
            subtitle={<>{result.evidence.comparison.respondents} respondents in total</>}
            table={comparisonTable(result.evidence.comparison, result.evidence.smallGroups)}
          >
            <ComparisonView comparison={result.evidence.comparison} smallGroups={result.evidence.smallGroups} />
          </ExportableChart>
          <p className="text-xs text-gray-400">
            This shows how each group answered. It does not show that one answer causes the other.
          </p>
        </article>
      )}
      {result?.error && <p className="text-sm text-red-600">{result.error}</p>}
    </div>
  );
}

// ── Selected Findings ─────────────────────────────────────────────────────────

export function SelectedFindingsTab({
  selected,
  onRemove,
  onMove,
}: {
  selected: SelectedFinding[];
  onRemove: (id: string) => void;
  onMove: (id: string, delta: -1 | 1) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (selected.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-500">
        Nothing selected yet. Use <strong>+ Add to presentation</strong> in Individual Results (or, optionally, in
        Compare Questions).
      </div>
    );
  }
  const btn = "w-7 h-7 rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 disabled:hover:bg-white text-sm";
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">
        These results, in this order, will be used to build your presentation. The exact numbers below are kept with
        each one.
      </p>
      <ol className="space-y-3">
        {selected.map((f, i) => {
          const open = openId === f.id;
          return (
            <li key={f.id} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    {f.ref.kind === "individual" ? "Individual result" : "Comparison"}
                  </p>
                  <h3 className="text-sm font-semibold text-gray-900 leading-snug">
                    {f.ref.kind === "individual" ? (
                      f.ref.question
                    ) : (
                      <>
                        “{f.ref.target}” <span className="font-normal text-gray-500">by</span> “{f.ref.group}”
                      </>
                    )}
                  </h3>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button type="button" className={btn} disabled={i === 0} onClick={() => onMove(f.id, -1)} aria-label="Move up">
                    ↑
                  </button>
                  <button type="button" className={btn} disabled={i === selected.length - 1} onClick={() => onMove(f.id, 1)} aria-label="Move down">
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
              </div>
              {f.error ? (
                <p className="text-sm text-red-600">
                  This result can no longer be calculated: {f.error} Remove it, or change the question type back in
                  Research Setup.
                </p>
              ) : (
                <>
                  <ul className="text-sm text-gray-700 space-y-0.5 list-disc pl-5">
                    {f.facts.slice(0, open ? undefined : 4).map((fact, k) => (
                      <li key={k}>{fact}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="text-xs font-medium text-blue-600 hover:text-blue-800"
                    onClick={() => setOpenId(open ? null : f.id)}
                  >
                    {open ? "Hide chart and details" : "Show chart and all numbers"}
                  </button>
                  {open && f.evidence?.kind === "individual" && <QuestionResult analysis={f.evidence.analysis} />}
                  {open && f.evidence?.kind === "comparison" && (
                    <ComparisonView comparison={f.evidence.comparison} smallGroups={f.evidence.smallGroups} />
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
