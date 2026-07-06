"use client";

import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import FindingSelector from "@/components/findings/FindingSelector";

export default function FindingsPage() {
  const { base, findings, allPivots, selectedIds, toggleSelected, researchContext } =
    useSession();

  // Guard: no CSV uploaded yet
  if (!base) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No survey data found. Please upload a CSV first.
          </p>
          <Link
            href="/"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        {/* Page header */}
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">
            Interesting Findings
          </h1>
          <p className="text-gray-500 text-sm">
            Each card below is a possible presentation slide.{" "}
            <strong>Select the stories you want to tell</strong>, then expand
            any card to see the supporting data and an optional AI
            interpretation.
          </p>
        </header>

        {findings.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center space-y-2">
            <p className="text-gray-500 text-sm">
              No findings were generated. Go back to Research Setup and make
              sure you have selected at least one cause and one result variable.
            </p>
            <Link
              href="/"
              className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              ← Back to Research Setup
            </Link>
          </div>
        ) : (
          <FindingSelector
            findings={findings}
            base={base}
            pivotTables={allPivots}
            selectedIds={selectedIds}
            onToggle={toggleSelected}
            researchContext={researchContext}
          />
        )}
      </div>
    </main>
  );
}
