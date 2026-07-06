"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { analyzeBase, detectDefaultCauses, detectDefaultResults } from "@/lib/csv";
import { useSession } from "@/components/shell/SessionProvider";
import ClassroomNotice from "@/components/ClassroomNotice";
import UploadArea from "@/components/UploadArea";
import ResearchSetup from "@/components/ResearchSetup";
import ResearchContextForm from "@/components/ResearchContextForm";
import StatsOverview from "@/components/StatsOverview";
import CategoryCountsView from "@/components/CategoryCountsView";

export default function Home() {
  const {
    base,
    fileName,
    causeColumns,
    resultColumns,
    allPivots,
    findings,
    researchContext,
    setBase,
    setCauseColumns,
    setResultColumns,
    setResearchContext,
  } = useSession();

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFile = useCallback(
    (file: File) => {
      setError(null);
      setLoading(true);
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const text = e.target?.result as string;
          const result = analyzeBase(text);
          setBase(result, file.name);
          setCauseColumns(detectDefaultCauses(result.categoricalColumns));
          setResultColumns(detectDefaultResults(result.categoricalColumns));
        } catch (err) {
          setError(
            "Failed to parse the CSV. Make sure it is a valid Google Forms export."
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
    [setBase, setCauseColumns, setResultColumns]
  );

  const toggleCause = useCallback(
    (col: string, checked: boolean) => {
      setCauseColumns(
        checked ? [...causeColumns, col] : causeColumns.filter((c) => c !== col)
      );
    },
    [causeColumns, setCauseColumns]
  );

  const toggleResult = useCallback(
    (col: string, checked: boolean) => {
      setResultColumns(
        checked
          ? [...resultColumns, col]
          : resultColumns.filter((c) => c !== col)
      );
    },
    [resultColumns, setResultColumns]
  );

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
        {/* Page header */}
        <header>
          <h1 className="text-3xl font-bold text-gray-900">Survey Analyzer</h1>
          <p className="mt-1 text-gray-500">
            Upload a Google Forms CSV to discover what your survey data might
            suggest for your presentation.
          </p>
        </header>

        {/* Classroom notice */}
        <ClassroomNotice />

        {/* Upload */}
        <UploadArea onFile={handleFile} />

        {loading && (
          <p className="text-center text-gray-500 animate-pulse">
            Parsing CSV…
          </p>
        )}

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        {base && !loading && (
          <div className="space-y-10">
            {/* ── Research Setup ─────────────────────────────────────── */}
            <section>
              <SectionHeading index={1} title="Research Setup" />
              <ResearchSetup
                categoricalColumns={base.categoricalColumns}
                causeColumns={causeColumns}
                resultColumns={resultColumns}
                pivotCount={allPivots.length}
                onCauseToggle={toggleCause}
                onResultToggle={toggleResult}
              />
            </section>

            {/* ── Research Context ─────────────────────────────────────── */}
            <section>
              <SectionHeading index={2} title="Research Context" />
              <ResearchContextForm
                context={researchContext}
                onChange={setResearchContext}
              />
            </section>

            {/* ── Findings CTA ────────────────────────────────────────── */}
            {findings.length > 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-blue-900">
                    {findings.length} interesting finding
                    {findings.length !== 1 ? "s" : ""} discovered
                  </p>
                  <p className="text-sm text-blue-700 mt-0.5">
                    Browse them, get an AI recommendation, and build your
                    presentation.
                  </p>
                </div>
                <Link
                  href="/findings"
                  className="flex-shrink-0 bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Explore Findings →
                </Link>
              </div>
            )}

            {/* ── Overview ────────────────────────────────────────────── */}
            <section>
              <SectionHeading index={3} title="Overview" />
              <StatsOverview
                fileName={fileName}
                totalRespondents={base.totalRespondents}
                headers={base.headers}
                categoricalColumns={base.categoricalColumns}
              />
            </section>

            {/* ── Category Counts ─────────────────────────────────────── */}
            {base.categoryCounts.length > 0 && (
              <section>
                <SectionHeading index={4} title="Category Counts" />
                <p className="text-sm text-gray-500 mb-4">
                  Full response breakdown for every detected categorical column.
                </p>
                <div className="space-y-4">
                  {base.categoryCounts.map(({ column, counts }) => (
                    <CategoryCountsView
                      key={column}
                      column={column}
                      counts={counts}
                      total={base.totalRespondents}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function SectionHeading({ index, title }: { index: number; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800 mb-3">
      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
        {index}
      </span>
      {title}
    </h2>
  );
}
