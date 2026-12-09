"use client";

import { useMemo, useState } from "react";
import type { SurveyDataset } from "@/lib/engine";
import { describeQuestion } from "@/lib/engine";
import { analysisTable, comparisonTable } from "@/lib/explorer/exportData";
import { computeComparison, pairKey } from "@/lib/advice/comparisons";
import type { AdviceFinding, AdviceResult } from "@/lib/advice/types";
import ExportableChart from "@/components/explorer/ExportableChart";
import QuestionResult, { BasisLine } from "@/components/explorer/QuestionResult";
import ComparisonView, { canCombine, DEFAULT_DISPLAY } from "@/components/explorer/ComparisonView";
import { DisplayControls } from "@/components/explorer/ExplorerTabs";
import { useSession } from "@/components/shell/SessionProvider";
import NarrationPanel from "./NarrationPanel";

export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`text-xs font-medium text-gray-400 hover:text-blue-700 ${className}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

// ── Graphs (the existing charts, with Copy image / Save PNG / Copy data) ─────

function Graph({ dataset, advice, id }: { dataset: SurveyDataset; advice: AdviceResult; id: string }) {
  const { comparisonDisplays, setComparisonDisplay } = useSession();
  const content = useMemo(() => {
    if (/^C\d+$/.test(id)) {
      const spec = advice.comparisons.find((c) => c.id === id);
      const c = spec ? computeComparison(dataset, spec) : null;
      if (!c) return null;
      const small = c.groups.filter((g) => g.size < 5).map((g) => g.label);
      return { kind: "cmp" as const, c, small };
    }
    const q = dataset.questions.find((x) => x.id === id);
    return q ? { kind: "q" as const, a: describeQuestion(dataset, q) } : null;
  }, [dataset, advice, id]);
  if (!content) return null;
  if (content.kind === "cmp") {
    const title = `${content.c.target.header} — by ${content.c.group.header}`;
    // Same graph settings as in the Data Explorer (display only; no AI request).
    const choosable = content.c.target.type === "single_choice" || content.c.target.type === "ordinal";
    const key = pairKey({ groupHeader: content.c.group.header, targetHeader: content.c.target.header });
    const display = (choosable && comparisonDisplays[key]) || DEFAULT_DISPLAY;
    return (
      <div className="space-y-2">
        {choosable && <DisplayControls value={display} combinable={canCombine(content.c)} onChange={(d) => setComparisonDisplay(key, d)} />}
        <ExportableChart title={title} subtitle={<>{content.c.respondents} respondents in total</>} table={comparisonTable(content.c, content.small)}>
          <p className="text-xs font-semibold text-gray-600 mb-2">{title}</p>
          <ComparisonView comparison={content.c} smallGroups={content.small} display={display} />
        </ExportableChart>
      </div>
    );
  }
  if (content.a.stats.kind === "open_ended") return null; // written answers are quoted in the finding instead
  return (
    <ExportableChart title={content.a.question.header} subtitle={<BasisLine basis={content.a.basis} />} table={analysisTable(content.a)}>
      <p className="text-xs font-semibold text-gray-600 mb-2">{content.a.question.header}</p>
      <QuestionResult analysis={content.a} />
    </ExportableChart>
  );
}

// ── One finding ──────────────────────────────────────────────────────────────

const KIND_LABEL: Record<AdviceFinding["kind"], string> = {
  contrast: "Contrast",
  comparison: "Group comparison",
  tendency: "Tendency",
  unexpected: "Unexpected",
  hypothesis: "Hypothesis",
  written: "Written answers",
};

function findingText(f: AdviceFinding): string {
  return [
    f.title,
    "",
    "Evidence:",
    ...f.evidence.map((e) => `- ${e}`),
    ...(f.written ? [`- ${f.written.count} of ${f.written.total} written answers: ${f.written.theme}`] : []),
    "",
    "What we can say:",
    ...f.whatWeCanSay.map((s) => `- ${s.text}`),
    ...(f.discussion.length ? ["", "Possible discussion:", ...f.discussion.map((d) => `- ${d}`)] : []),
  ].join("\n");
}

export function FindingCard({ finding, index, dataset, advice }: { finding: AdviceFinding; index: number; dataset: SurveyDataset; advice: AdviceResult }) {
  const [showGraphs, setShowGraphs] = useState(true);
  // Written answers are quoted in the evidence, so only chartable questions and comparisons are drawn.
  const graphs = finding.graphs.filter((g) => /^C\d+$/.test(g) || dataset.questions.find((q) => q.id === g)?.type !== "open_ended");
  return (
    <article className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
      <header className="px-6 pt-5 pb-3 flex items-start gap-3">
        <span className="w-8 h-8 rounded-full bg-blue-600 text-white text-sm font-bold flex items-center justify-center flex-shrink-0">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600">{KIND_LABEL[finding.kind]}</p>
          <h2 className="text-lg font-bold text-gray-900 leading-snug">{finding.title}</h2>
        </div>
        <CopyButton text={findingText(finding)} label="Copy all" className="mt-1 flex-shrink-0" />
      </header>

      <div className="px-6 pb-6 space-y-5">
        {(finding.evidence.length > 0 || finding.written) && (
          <section className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">Evidence</h3>
            <ul className="space-y-1 text-[15px] text-gray-800">
              {finding.evidence.map((e, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-slate-400">•</span>
                  <span>{e}</span>
                </li>
              ))}
              {finding.written && (
                <li className="flex gap-2">
                  <span className="text-slate-400">•</span>
                  <span>
                    <strong>
                      {finding.written.count} of {finding.written.total}
                    </strong>{" "}
                    written answers: {finding.written.theme}
                  </span>
                </li>
              )}
            </ul>
            {finding.written && finding.written.quotes.length > 0 && (
              <div className="mt-2 space-y-1">
                {finding.written.quotes.map((q, i) => (
                  <p key={i} className="text-sm italic text-gray-600 border-l-2 border-slate-300 pl-3">
                    “{q}”
                  </p>
                ))}
              </div>
            )}
          </section>
        )}

        {finding.whatWeCanSay.length > 0 && (
          <section>
            <h3 className="text-sm font-semibold text-gray-900 mb-2">What you can say</h3>
            <ul className="space-y-2">
              {finding.whatWeCanSay.map((s, i) => (
                <li
                  key={i}
                  className={`group rounded-lg px-3 py-2 border flex items-start gap-3 ${
                    s.kind === "observation" ? "bg-white border-gray-100" : "bg-violet-50/50 border-violet-100"
                  }`}
                >
                  <span
                    className={`mt-0.5 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded flex-shrink-0 ${
                      s.kind === "observation" ? "bg-sky-50 text-sky-700" : "bg-violet-100 text-violet-700"
                    }`}
                  >
                    {s.kind === "observation" ? "Fact" : "Meaning"}
                  </span>
                  <p className="flex-1 text-[15px] text-gray-800 leading-relaxed">{s.text}</p>
                  <CopyButton text={s.text} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {finding.discussion.length > 0 && (
          <section className="rounded-xl bg-amber-50/60 border border-amber-100 px-4 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700 mb-1.5">Possible discussion</h3>
            <ul className="space-y-1 text-[15px] text-gray-800">
              {finding.discussion.map((d, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-amber-500">?</span>
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {graphs.length > 0 && (
          <section className="space-y-3">
            <button type="button" onClick={() => setShowGraphs(!showGraphs)} className="text-sm font-semibold text-gray-900">
              {showGraphs ? "▾" : "▸"} Graphs ({graphs.length})
            </button>
            {showGraphs && (
              <div className="space-y-4">
                {graphs.map((id) => (
                  <div key={id} className="border border-gray-100 rounded-xl p-4">
                    <Graph dataset={dataset} advice={advice} id={id} />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <NarrationPanel finding={finding} index={index} />
      </div>
    </article>
  );
}
