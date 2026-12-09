"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import {
  analyzeBase,
  detectDefaultCauses,
  detectDefaultResults,
} from "@/lib/csv";
import type { QuestionType } from "@/lib/engine";
import { TYPE_LABELS } from "@/lib/explorer/findings";
import type { ResearchContext } from "@/lib/research-context";
import { useSession } from "@/components/shell/SessionProvider";
import ClassroomNotice from "@/components/ClassroomNotice";
import UploadArea from "@/components/UploadArea";
import ProjectButtons from "@/components/shell/ProjectButtons";
import ResearchSetup from "@/components/ResearchSetup";
import ResearchContextForm from "@/components/ResearchContextForm";
import QuestionTypePanel from "@/components/setup/QuestionTypePanel";
import ResearchFitWarning from "@/components/ResearchFitWarning";

export default function Home() {
  const {
    base,
    fileName,
    profile,
    overrides,
    causeColumns,
    resultColumns,
    allPivots,
    researchContext,
    setBase,
    setOverride,
    setCauseColumns,
    setResultColumns,
    setResearchContext,
  } = useSession();

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const handleFile = useCallback(
    (file: File) => {
      setError(null);
      setLoading(true);
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const text = e.target?.result as string;
          const result = analyzeBase(text);
          if (result.headers.length === 0 || result.rows.length === 0) {
            throw new Error("No data rows found.");
          }
          setBase(result, file.name);
          // Defaults for the current AI Coach only (optional; see Advanced settings).
          setCauseColumns(detectDefaultCauses(result.categoricalColumns));
          setResultColumns(detectDefaultResults(result.categoricalColumns));
        } catch (err) {
          setError(
            "Failed to read the CSV. Make sure it is a Google Forms (or spreadsheet) CSV export.",
          );
          console.error(err);
        } finally {
          setLoading(false);
        }
      };
      reader.onerror = () => {
        setError("Could not read the file.");
        setLoading(false);
      };
      reader.readAsText(file, "utf-8");
    },
    [setBase, setCauseColumns, setResultColumns],
  );

  const toggleCause = useCallback(
    (col: string, checked: boolean) =>
      setCauseColumns(
        checked
          ? [...causeColumns, col]
          : causeColumns.filter((c) => c !== col),
      ),
    [causeColumns, setCauseColumns],
  );
  const toggleResult = useCallback(
    (col: string, checked: boolean) =>
      setResultColumns(
        checked
          ? [...resultColumns, col]
          : resultColumns.filter((c) => c !== col),
      ),
    [resultColumns, setResultColumns],
  );

  const typeCounts = profile
    ? (Object.keys(TYPE_LABELS) as QuestionType[])
        .map(
          (t) =>
            [
              t,
              profile.questions.filter((q) => q.question.type === t).length,
            ] as const,
        )
        .filter(([, n]) => n > 0)
    : [];

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-8">
        <header>
          <h1 className="text-3xl font-bold text-gray-900">Research Setup</h1>
          <p className="mt-1 text-gray-500">
            Upload your survey results (Google Forms CSV) and describe what your
            research is about.
          </p>
        </header>

        <ClassroomNotice />
        <UploadArea onFile={handleFile} />
        {!base && (
          <div className="flex items-center justify-center gap-2 text-sm text-gray-500 -mt-2">
            <span>Continuing earlier work?</span>
            <ProjectButtons openOnly />
          </div>
        )}

        {loading && (
          <p className="text-center text-gray-500 animate-pulse">
            Reading CSV…
          </p>
        )}
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        {base && profile && !loading && (
          <div className="space-y-8">
            {/* 1. The survey */}
            <section className="space-y-3">
              <SectionHeading index={1} title="Your survey" />
              <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
                <p className="text-sm text-gray-700">
                  <span className="font-semibold">{fileName}</span> —{" "}
                  {profile.respondents} respondents, {profile.questions.length}{" "}
                  columns
                  {profile.blankRowsDropped > 0 && (
                    <span className="text-gray-400">
                      {" "}
                      ({profile.blankRowsDropped} completely blank rows ignored)
                    </span>
                  )}
                  .
                </p>
                <div className="flex flex-wrap gap-2">
                  {typeCounts.map(([t, n]) => (
                    <span
                      key={t}
                      className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-700"
                    >
                      {TYPE_LABELS[t]}:{" "}
                      <span className="font-semibold">{n}</span>
                    </span>
                  ))}
                </div>
              </div>
              <QuestionTypePanel
                profile={profile}
                overrides={overrides}
                onChange={setOverride}
              />
            </section>

            {/* 2. Research focus */}
            <section className="space-y-3">
              <SectionHeading index={2} title="Your research" />
              <ResearchFitWarning showLink={false} />
              <ResearchFocusForm
                context={researchContext}
                onChange={setResearchContext}
              />
            </section>

            {/* Next step */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-blue-900">
                  Next: explore your results
                </p>
                <p className="text-sm text-blue-700 mt-0.5">
                  See clear graphs of every question, then get AI advice about
                  your whole survey.
                </p>
              </div>
              <Link
                href="/findings"
                className="flex-shrink-0 text-center bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
              >
                Open Data Explorer →
              </Link>
            </div>

            {/* Advanced settings — collapsed by default */}
            <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <button
                type="button"
                className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-gray-50"
                onClick={() => setAdvancedOpen((v) => !v)}
                aria-expanded={advancedOpen}
              >
                <div>
                  <p className="text-sm font-semibold text-gray-800">
                    Advanced settings
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Optional. Most students can skip this.
                  </p>
                </div>
                <span className="text-gray-400 text-xs ml-3">
                  {advancedOpen ? "▲ Close" : "▼ Open"}
                </span>
              </button>
              {advancedOpen && (
                <div className="border-t border-gray-100 p-5 space-y-5">
                  <ResearchContextForm
                    context={researchContext}
                    onChange={setResearchContext}
                  />
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-gray-800">
                      AI Coach variables (optional)
                    </p>
                    <p className="text-xs text-gray-500">
                      Used only by the current AI Coach step, which will be
                      redesigned. The Data Explorer does not need them.
                      Pre-selected automatically.
                    </p>
                    <ResearchSetup
                      categoricalColumns={base.categoricalColumns}
                      causeColumns={causeColumns}
                      resultColumns={resultColumns}
                      pivotCount={allPivots.length}
                      onCauseToggle={toggleCause}
                      onResultToggle={toggleResult}
                    />
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

const inputClass =
  "w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 text-gray-800 placeholder:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-300";

function ResearchFocusForm({
  context,
  onChange,
}: {
  context: ResearchContext;
  onChange: (c: ResearchContext) => void;
}) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-800">
          Research topic
        </span>
        <input
          className={inputClass}
          value={context.topic ?? ""}
          onChange={(e) => onChange({ ...context, topic: e.target.value })}
          placeholder="e.g. University students' part-time jobs and spending"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-800">
          Research question
        </span>
        <input
          className={inputClass}
          value={context.researchQuestion ?? ""}
          onChange={(e) =>
            onChange({ ...context, researchQuestion: e.target.value })
          }
          placeholder="e.g. How do students with and without part-time jobs spend their money?"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-gray-800">
          Hypothesis{" "}
          <span className="font-normal text-gray-400">— optional</span>
        </span>
        <textarea
          rows={2}
          className={`${inputClass} resize-none`}
          value={context.hypothesis}
          onChange={(e) => onChange({ ...context, hypothesis: e.target.value })}
          placeholder="e.g. Students with a part-time job spend more on food each month."
        />
        <span className="block text-xs text-gray-400">
          A hypothesis is your guess before looking at the data. It is fine if
          the data does not support it — that is a finding too.
        </span>
      </label>
    </div>
  );
}

function SectionHeading({ index, title }: { index: number; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800">
      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
        {index}
      </span>
      {title}
    </h2>
  );
}
