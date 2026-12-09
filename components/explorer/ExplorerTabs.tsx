"use client";

import { useMemo, useState } from "react";
import type { SurveyDataset, SurveyProfile } from "@/lib/engine";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import {
  buildFinding,
  canGroupBy,
  findingId,
  TYPE_LABELS,
} from "@/lib/explorer/findings";
import QuestionResult, { BasisLine, TypeBadge } from "./QuestionResult";
import ComparisonView, { canCombine, DEFAULT_DISPLAY } from "./ComparisonView";
import ExportableChart from "./ExportableChart";
import { analysisTable, comparisonTable } from "@/lib/explorer/exportData";
import { useSession } from "@/components/shell/SessionProvider";
import { MAX_CHOSEN, pairKey, sameChosen } from "@/lib/advice/comparisons";

// ── Individual Results ────────────────────────────────────────────────────────

export function IndividualResultsTab({ profile }: { profile: SurveyProfile }) {
  const substantive = profile.questions.filter(
    (q) => q.question.type !== "metadata",
  );
  const metadata = profile.questions.filter(
    (q) => q.question.type === "metadata",
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Every question in your survey, with counts and percentages. Copy or save
        any graph you want to use in your slides.
      </p>
      {substantive.map((a, i) => {
        return (
          <article
            key={a.question.id}
            className="bg-white border border-gray-200 rounded-xl p-5 space-y-3"
          >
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
          Not shown (not survey questions):{" "}
          {metadata.map((m) => m.question.header).join(", ")}. If one of these
          is a real question, change its type in Research Setup.
        </p>
      )}
    </div>
  );
}

// ── Compare Questions ─────────────────────────────────────────────────────────

const selectClass =
  "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-300";

export function CompareTab({ dataset }: { dataset: SurveyDataset }) {
  const {
    chosenComparisons,
    savedComparisons,
    toggleChosenComparison,
    saveComparison,
    removeComparison,
    comparisonDisplays,
    setComparisonDisplay,
  } = useSession();
  // Saved comparisons, plus any ticked for the AI before saving existed.
  const listed = [
    ...savedComparisons,
    ...chosenComparisons.filter(
      (c) => !savedComparisons.some((x) => sameChosen(x, c)),
    ),
  ];
  const groupable = dataset.questions.filter((q) => canGroupBy(q.type));
  const targets = dataset.questions.filter((q) => q.type !== "metadata");
  const [groupId, setGroupId] = useState<string>(groupable[0]?.id ?? "");
  const [targetId, setTargetId] = useState<string>("");

  const group = dataset.questions.find(
    (q) => q.id === groupId && canGroupBy(q.type),
  );
  const target = dataset.questions.find(
    (q) => q.id === targetId && q.type !== "metadata",
  );

  const view = (c: { groupHeader: string; targetHeader: string }) => {
    const g = dataset.questions.find((q) => q.header === c.groupHeader);
    const t = dataset.questions.find((q) => q.header === c.targetHeader);
    if (g && t) {
      setGroupId(g.id);
      setTargetId(t.id);
    }
  };

  const result = useMemo(
    () =>
      group && target && group.id !== target.id
        ? buildFinding(dataset, {
            kind: "comparison",
            group: group.header,
            target: target.header,
          })
        : null,
    [dataset, group, target],
  );
  const displayKey =
    group &&
    target &&
    (target.type === "single_choice" || target.type === "ordinal")
      ? pairKey({ groupHeader: group.header, targetHeader: target.header })
      : null;
  const display =
    (displayKey && comparisonDisplays[displayKey]) || DEFAULT_DISPLAY;

  if (groupable.length === 0) {
    return (
      <p className="text-sm text-gray-500 bg-white border border-gray-200 rounded-xl p-5">
        None of your questions can be used for grouping. Grouping needs a
        single-choice or scale question (for example, gender or year). You can
        change question types in Research Setup.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        <span className="font-medium text-gray-700">Optional.</span> The AI
        advice finds interesting comparisons for you automatically. Use this if
        you want to look at a particular pair of questions yourself.
      </p>
      <div className="bg-white border border-gray-200 rounded-xl p-5 grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <label className="space-y-1 block">
          <span className="text-xs font-semibold text-gray-600">
            1. Split respondents into groups by…
          </span>
          <select
            className={selectClass}
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            aria-label="Grouping question"
          >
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
          <span className="text-xs font-semibold text-gray-600">
            2. …and look at their answers to
          </span>
          <select
            className={selectClass}
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            aria-label="Question to analyze"
          >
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
                  “{result.ref.target}”{" "}
                  <span className="font-normal text-gray-500">by</span> “
                  {result.ref.group}”
                </>
              )}
            </h3>
          </div>
          {displayKey && (
            <DisplayControls
              value={display}
              combinable={canCombine(result.evidence.comparison)}
              onChange={(d) => setComparisonDisplay(displayKey, d)}
            />
          )}
          <ExportableChart
            title={`${result.evidence.comparison.target.header} — by ${result.evidence.comparison.group.header}`}
            subtitle={
              <>{result.evidence.comparison.respondents} respondents in total</>
            }
            table={comparisonTable(
              result.evidence.comparison,
              result.evidence.smallGroups,
            )}
          >
            <ComparisonView
              comparison={result.evidence.comparison}
              smallGroups={result.evidence.smallGroups}
              display={display}
            />
          </ExportableChart>
          <p className="text-xs text-gray-400">
            This shows how each group answered. It does not show that one answer
            causes the other.
          </p>
          {target && group && target.type !== "open_ended" && (
            <ChooseForAdvice
              current={{
                groupHeader: group.header,
                targetHeader: target.header,
              }}
              chosen={chosenComparisons}
              saved={listed}
              onSave={saveComparison}
              onToggle={(c) => {
                saveComparison(c);
                toggleChosenComparison(c);
              }}
            />
          )}
        </article>
      )}
      {listed.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl px-5 py-4 space-y-3">
          <div>
            <p className="text-sm font-semibold text-gray-800">
              Your saved comparisons ({listed.length})
            </p>
            <p className="text-xs text-gray-500">
              Tick “Use in AI advice” for the ones you want the AI to discuss (
              {chosenComparisons.length} of {MAX_CHOSEN} ticked).
            </p>
          </div>
          <ul className="divide-y divide-gray-100">
            {listed.map((c) => {
              const used = chosenComparisons.some((x) => sameChosen(x, c));
              const showing =
                group?.header === c.groupHeader &&
                target?.header === c.targetHeader;
              return (
                <li
                  key={`${c.groupHeader}\u0000${c.targetHeader}`}
                  className="py-2 flex flex-col sm:flex-row sm:items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => view(c)}
                    className={`flex-1 min-w-0 text-left text-sm ${showing ? "text-blue-700 font-medium" : "text-gray-700 hover:text-blue-700"}`}
                  >
                    “{c.targetHeader}”{" "}
                    <span className="text-gray-500 font-normal">by</span> “
                    {c.groupHeader}”
                    {showing && (
                      <span className="text-xs text-blue-600"> — showing</span>
                    )}
                  </button>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <label className="flex items-center gap-1.5 text-xs text-gray-700">
                      <input
                        type="checkbox"
                        checked={used}
                        disabled={
                          !used && chosenComparisons.length >= MAX_CHOSEN
                        }
                        onChange={() => toggleChosenComparison(c)}
                      />
                      Use in AI advice
                    </label>
                    {!showing && (
                      <button
                        type="button"
                        className="text-xs text-blue-600 hover:text-blue-800"
                        onClick={() => view(c)}
                      >
                        View
                      </button>
                    )}
                    <button
                      type="button"
                      className="text-xs text-gray-500 hover:text-red-600"
                      onClick={() => removeComparison(c)}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {result?.error && <p className="text-sm text-red-600">{result.error}</p>}
    </div>
  );
}

type Pair = { groupHeader: string; targetHeader: string };

function ChooseForAdvice({
  current,
  chosen,
  saved,
  onSave,
  onToggle,
}: {
  current: Pair;
  chosen: Pair[];
  saved: Pair[];
  onSave: (c: Pair) => void;
  onToggle: (c: Pair) => void;
}) {
  const checked = chosen.some((c) => sameChosen(c, current));
  const isSaved = saved.some((c) => sameChosen(c, current));
  const full = !checked && chosen.length >= MAX_CHOSEN;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={isSaved}
          onClick={() => onSave(current)}
          className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50 disabled:border-gray-200 disabled:text-gray-500 disabled:hover:bg-transparent"
        >
          {isSaved ? "✓ Saved" : "Save comparison"}
        </button>
        <span className="text-xs text-gray-500">
          Saved comparisons stay in your list below while you try other pairs.
        </span>
      </div>
      <label
        className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${checked ? "border-blue-300 bg-blue-50" : "border-gray-200"} ${full ? "opacity-60" : "cursor-pointer"}`}
      >
        <input
          type="checkbox"
          className="mt-0.5"
          checked={checked}
          disabled={full}
          onChange={() => onToggle(current)}
        />
        <span className="text-sm text-gray-800">
          Include this comparison in the AI advice
          <span className="block text-xs text-gray-500">
            {full
              ? `You have already chosen ${MAX_CHOSEN} comparisons. Remove one to add this.`
              : "The AI will always discuss it, even if it is not about your research question."}
          </span>
        </span>
      </label>
    </div>
  );
}

export function DisplayControls({
  value,
  combinable,
  onChange,
}: {
  value: { chart: "stacked" | "grouped"; combine: boolean };
  combinable: boolean;
  onChange: (v: { chart: "stacked" | "grouped"; combine: boolean }) => void;
}) {
  const seg = (active: boolean) =>
    `px-3 py-1 text-xs font-medium ${active ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-50"}`;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-600">
      <div className="flex items-center gap-2">
        <span>Graph:</span>
        <div className="inline-flex rounded-md border border-gray-200 overflow-hidden">
          <button
            type="button"
            className={seg(value.chart === "stacked")}
            onClick={() => onChange({ ...value, chart: "stacked" })}
          >
            100% stacked
          </button>
          <button
            type="button"
            className={seg(value.chart === "grouped")}
            onClick={() => onChange({ ...value, chart: "grouped" })}
          >
            Side by side
          </button>
        </div>
      </div>
      {combinable && (
        <div className="flex items-center gap-2">
          <span>Answers:</span>
          <div className="inline-flex rounded-md border border-gray-200 overflow-hidden">
            <button
              type="button"
              className={seg(!value.combine)}
              onClick={() => onChange({ ...value, combine: false })}
            >
              All 5
            </button>
            <button
              type="button"
              className={seg(value.combine)}
              onClick={() => onChange({ ...value, combine: true })}
            >
              3 categories
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
