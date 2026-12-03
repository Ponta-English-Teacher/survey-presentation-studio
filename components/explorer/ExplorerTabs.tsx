"use client";

import { useMemo, useState } from "react";
import type { SurveyDataset, SurveyProfile } from "@/lib/engine";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import { buildFinding, canGroupBy, findingId, TYPE_LABELS } from "@/lib/explorer/findings";
import QuestionResult, { BasisLine, TypeBadge } from "./QuestionResult";
import ComparisonView from "./ComparisonView";
import ExportableChart from "./ExportableChart";
import { analysisTable, comparisonTable } from "@/lib/explorer/exportData";

// ── Individual Results ────────────────────────────────────────────────────────

export function IndividualResultsTab({ profile }: { profile: SurveyProfile }) {
  const substantive = profile.questions.filter((q) => q.question.type !== "metadata");
  const metadata = profile.questions.filter((q) => q.question.type === "metadata");

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Every question in your survey, with counts and percentages. Copy or save any graph you want to use in your slides.
      </p>
      {substantive.map((a, i) => {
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

export function CompareTab({ dataset }: { dataset: SurveyDataset }) {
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
        <span className="font-medium text-gray-700">Optional.</span> The AI advice finds interesting comparisons for you
        automatically. Use this if you want to look at a particular pair of questions yourself.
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
