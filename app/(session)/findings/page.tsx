"use client";

import { useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import { CompareTab, IndividualResultsTab, SelectedFindingsTab } from "@/components/explorer/ExplorerTabs";

type Tab = "individual" | "compare" | "selected";

export default function DataExplorerPage() {
  const { dataset, profile, selectedFindings, addFinding, removeFinding, moveFinding } = useSession();
  const [tab, setTab] = useState<Tab>("individual");

  if (!dataset || !profile) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">No survey data found. Please upload a CSV first.</p>
          <Link href="/" className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800">
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "individual", label: "Individual Results" },
    { id: "compare", label: "Compare Questions (optional)" },
    { id: "selected", label: `Selected Findings (${selectedFindings.length})` },
  ];

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">Data Explorer</h1>
          <p className="text-gray-500 text-sm">
            {profile.respondents} respondents · {profile.questions.filter((q) => q.question.type !== "metadata").length}{" "}
            questions. Look at the results for each question, choose what to present, and compare groups if you wish.
          </p>
        </header>

        <div role="tablist" className="flex gap-1 border-b border-gray-200 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${
                tab === t.id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel">
          {tab === "individual" && (
            <IndividualResultsTab profile={profile} selected={selectedFindings} onAdd={addFinding} onRemove={removeFinding} />
          )}
          {tab === "compare" && (
            <CompareTab dataset={dataset} selected={selectedFindings} onAdd={addFinding} onRemove={removeFinding} />
          )}
          {tab === "selected" && (
            <SelectedFindingsTab selected={selectedFindings} onRemove={removeFinding} onMove={moveFinding} />
          )}
        </div>
      </div>
    </main>
  );
}
