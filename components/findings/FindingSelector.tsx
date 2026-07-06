"use client";

import Link from "next/link";
import type { PresentationFinding } from "@/lib/findings";
import type { BaseAnalysis, PivotTable } from "@/lib/csv";
import type { ResearchContext } from "@/lib/research-context";
import FindingHeadlineCard from "@/components/findings/FindingHeadlineCard";

interface Props {
  findings: PresentationFinding[];
  base: BaseAnalysis;
  pivotTables: PivotTable[];
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  researchContext: ResearchContext;
}

export default function FindingSelector({
  findings,
  base,
  pivotTables,
  selectedIds,
  onToggle,
  researchContext,
}: Props) {
  return (
    <div className="space-y-3">
      {/* Finding cards */}
      {findings.map((finding) => (
        <FindingHeadlineCard
          key={finding.id}
          finding={finding}
          base={base}
          pivotTables={pivotTables}
          selected={selectedIds.has(finding.id)}
          onToggleSelect={() => onToggle(finding.id)}
          researchContext={researchContext}
        />
      ))}

      {/* Sticky bottom bar — primary CTA is to get AI recommendation */}
      <div className="sticky bottom-4 z-10">
        <div className="bg-white border border-gray-200 rounded-xl px-5 py-3 flex items-center justify-between shadow-md gap-4">
          <p className="text-sm text-gray-500">
            Explore the findings above, then get an AI recommendation for your presentation.
          </p>
          <Link
            href="/coach"
            className="flex-shrink-0 text-sm font-semibold px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
          >
            Get AI Recommendation →
          </Link>
        </div>
      </div>
    </div>
  );
}
