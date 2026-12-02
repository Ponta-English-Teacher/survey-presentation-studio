"use client";

import { useState } from "react";
import type { OverrideMap, QuestionAnalysis, QuestionOverride, QuestionType, SelectionDelimiter, SurveyProfile } from "@/lib/engine";
import { TYPE_LABELS } from "@/lib/explorer/findings";

const TYPE_HELP: Record<QuestionType, string> = {
  single_choice: "Each person chose one answer (e.g. Yes / No).",
  multiple_choice: "People could tick several answers (checkboxes).",
  ordinal: "Answers have a natural order (e.g. Disagree → Agree, 1–5).",
  numeric: "Answers are numbers (e.g. age, hours, yen).",
  open_ended: "People wrote their own answer.",
  metadata: "Not a survey question (e.g. timestamp, e-mail).",
};

const TYPES = Object.keys(TYPE_LABELS) as QuestionType[];
const DELIMITERS: { value: SelectionDelimiter; label: string }[] = [
  { value: ",", label: "Comma ( , )" },
  { value: ";", label: "Semicolon ( ; )" },
  { value: "|", label: "Bar ( | )" },
  { value: "、", label: "Japanese comma ( 、 )" },
];

interface Props {
  profile: SurveyProfile;
  overrides: OverrideMap;
  onChange: (header: string, override: QuestionOverride | null) => void;
}

/** Lists every column with its detected type; students can correct any of them. */
export default function QuestionTypePanel({ profile, overrides, onChange }: Props) {
  const toCheck = profile.questions.filter((q) => q.question.detection.needsReview).length;
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-gray-50"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800">Question types</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Detected automatically.{" "}
            {toCheck > 0 ? (
              <span className="text-amber-700 font-medium">
                {toCheck} question{toCheck > 1 ? "s" : ""} may need checking.
              </span>
            ) : (
              "Everything looks fine — open only if a result looks wrong."
            )}
          </p>
        </div>
        <span className="text-gray-400 text-xs flex-shrink-0 ml-3">{open ? "▲ Close" : "▼ Check / correct"}</span>
      </button>
      {open && (
        <ul className="border-t border-gray-100 divide-y divide-gray-100">
          {profile.questions.map((a) => (
            <QuestionRow key={a.question.id} analysis={a} override={overrides[a.question.header]} onChange={onChange} />
          ))}
        </ul>
      )}
    </div>
  );
}

function QuestionRow({
  analysis,
  override,
  onChange,
}: {
  analysis: QuestionAnalysis;
  override: QuestionOverride | undefined;
  onChange: Props["onChange"];
}) {
  const q = analysis.question;
  const d = q.detection;
  const header = q.header;
  const [optionsText, setOptionsText] = useState((override?.options ?? []).join("\n"));
  const [showOptions, setShowOptions] = useState(Boolean(override?.options?.length));

  const orderLabels =
    q.type === "ordinal" && analysis.stats.kind === "categorical" ? analysis.stats.options.map((o) => o.label) : [];

  function moveLevel(i: number, delta: -1 | 1) {
    const next = [...orderLabels];
    const j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(header, { type: "ordinal", ordinalOrder: next });
  }

  return (
    <li className="px-5 py-4 space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-800 leading-snug">{header}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {d.needsReview && <span className="text-amber-700 font-medium">Please check: </span>}
            {d.reasons.join(" ")}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <select
            aria-label={`Type of ${header}`}
            className={`text-sm border rounded-lg px-2 py-1.5 bg-white ${d.needsReview ? "border-amber-300" : "border-gray-200"}`}
            value={q.type}
            title={TYPE_HELP[q.type]}
            onChange={(e) => onChange(header, { type: e.target.value as QuestionType })}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
                {d.alternatives.includes(t) ? " (possible)" : ""}
              </option>
            ))}
          </select>
          {override && (
            <button
              type="button"
              className="text-xs text-gray-500 hover:text-gray-800 whitespace-nowrap"
              onClick={() => {
                onChange(header, null);
                setOptionsText("");
                setShowOptions(false);
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>
      <p className="text-[11px] text-gray-400">{TYPE_HELP[q.type]}</p>

      {q.type === "multiple_choice" && (
        <div className="bg-gray-50 rounded-lg p-3 space-y-2">
          <label className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
            Answers are separated by
            <select
              className="text-xs border border-gray-200 rounded-md px-2 py-1 bg-white"
              value={q.delimiter ?? ","}
              onChange={(e) =>
                onChange(header, { ...override, type: "multiple_choice", delimiter: e.target.value as SelectionDelimiter })
              }
            >
              {DELIMITERS.map((x) => (
                <option key={x.value} value={x.value}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          {!showOptions ? (
            <button type="button" className="text-xs font-medium text-blue-600 hover:text-blue-800" onClick={() => setShowOptions(true)}>
              An option contains a comma (e.g. “Fast food, snacks”)? List the options →
            </button>
          ) : (
            <div className="space-y-1.5">
              <p className="text-xs text-gray-600">Type the answer options exactly as in the form, one per line:</p>
              <textarea
                rows={4}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
              />
              <button
                type="button"
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                onClick={() => {
                  const options = optionsText
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  onChange(header, {
                    ...override,
                    type: "multiple_choice",
                    delimiter: q.delimiter,
                    options: options.length ? options : undefined,
                  });
                }}
              >
                Apply options
              </button>
            </div>
          )}
        </div>
      )}

      {q.type === "ordinal" && !q.numericCoded && orderLabels.length > 1 && (
        <div className="bg-gray-50 rounded-lg p-3 space-y-1.5">
          <p className="text-xs text-gray-600">
            Order from lowest to highest
            {q.orderSource === "unknown" && <span className="text-amber-700 font-medium"> — please put these in order</span>}:
          </p>
          <ol className="space-y-1">
            {orderLabels.map((label, i) => (
              <li key={label} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-xs text-gray-400 tabular-nums">{i + 1}.</span>
                <span className="flex-1 text-gray-700">{label}</span>
                <button
                  type="button"
                  aria-label={`Move ${label} up`}
                  className="w-6 h-6 rounded border border-gray-200 bg-white text-xs text-gray-500 disabled:opacity-30"
                  disabled={i === 0}
                  onClick={() => moveLevel(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${label} down`}
                  className="w-6 h-6 rounded border border-gray-200 bg-white text-xs text-gray-500 disabled:opacity-30"
                  disabled={i === orderLabels.length - 1}
                  onClick={() => moveLevel(i, 1)}
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}
