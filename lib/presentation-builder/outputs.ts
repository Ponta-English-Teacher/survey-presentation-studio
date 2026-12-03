/**
 * Everything derived from the plan: speaking points (for the student) and the
 * Gamma / Felo prompt (for the slide tool). Because both are built from the
 * same plan, they always match the slides.
 *
 * The Gamma / Felo prompt contains slide content, verified chart data and
 * design instructions only — never talking points, narration or the
 * student's private comments.
 */
import type { FindingRef, SelectedFinding } from "../explorer/findings";
import { analysisTable, comparisonTable, type Table } from "../explorer/exportData";
import type { PlanSlide, PresentationPlan } from "./types";
import { hasCommentBox } from "./types";

const KIND_LABEL: Record<PlanSlide["kind"], string> = {
  title: "Title",
  question: "Research question",
  participants: "Participants",
  finding: "Finding",
  conclusion: "Conclusion",
};

// ── Speaking points ───────────────────────────────────────────────────────────

/** The student's speaking points: chosen talking points and own comments, slide by slide. */
export function formatSpeakingPoints(plan: PresentationPlan): string {
  const lines: string[] = [`SPEAKING POINTS — ${plan.title}`, ""];
  plan.slides.forEach((s, i) => {
    lines.push(`Slide ${i + 1} · ${KIND_LABEL[s.kind]} — ${s.title}`);
    const chosen = s.points.filter((p) => p.selected);
    for (const p of chosen) lines.push(`  • ${p.text}${p.kind === "interpretation" ? "  (possible explanation)" : ""}`);
    if (hasCommentBox(s)) {
      lines.push(s.comment.trim() ? `  ★ My comment: ${s.comment.trim()}` : s.kind === "finding" ? "  ★ My comment: (not written yet)" : "");
    }
    lines.push("");
  });
  return lines.filter((l, i, all) => !(l === "" && all[i - 1] === "")).join("\n").trim() + "\n";
}

export function speakingPointsFileName(plan: PresentationPlan): string {
  const base = plan.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "presentation";
  return `${base}-speaking-points.txt`;
}

// ── Gamma / Felo prompt ───────────────────────────────────────────────────────

export type EvidenceLookup = (ref: FindingRef) => SelectedFinding | null;

function chartHint(f: SelectedFinding): string {
  const e = f.evidence;
  if (!e) return "Text slide";
  if (e.kind === "comparison") {
    return e.comparison.target.type === "numeric"
      ? "Grouped bars comparing the average for each group"
      : "Grouped (clustered) bar chart: one cluster per group, percentages within each group";
  }
  switch (e.analysis.stats.kind) {
    case "categorical":
      return e.analysis.stats.ordered ? "Bar chart, bars in scale order (do not sort)" : "Bar chart, largest first";
    case "multiple":
      return "Horizontal bar chart (people could choose several options, so percentages add up to more than 100%)";
    case "numeric":
      return "Histogram or a simple summary (average, median, lowest, highest)";
    case "open_ended":
      return "Two or three short quote cards (quotes exactly as written)";
    default:
      return "Text slide";
  }
}

function tableOf(f: SelectedFinding): Table {
  const e = f.evidence;
  if (!e) return [];
  return e.kind === "individual" ? analysisTable(e.analysis) : comparisonTable(e.comparison, e.smallGroups);
}

function formatTable(t: Table): string[] {
  return t.slice(1).map((row) => (row.length === 0 ? "" : `    ${row.join(" | ")}`)).filter((l, i, a) => l || a[i - 1]);
}

export function formatPresentationPrompt(plan: PresentationPlan, evidenceFor: EvidenceLookup): string {
  const bar = "═".repeat(56);
  const lines: string[] = [
    bar,
    "GAMMA / FELO PRESENTATION BRIEF",
    bar,
    "",
    "Instructions:",
    `1. Create exactly ${plan.slides.length} slides, in this order.`,
    "2. Use the chart data exactly as given. Do not invent, estimate, round differently or change any number.",
    "3. Do not add slides, sections or text that are not listed here (no limitations slide, no extra conclusions).",
    "4. Do not add speaker notes or narration — the students will speak in their own words.",
    "5. Design: clean, modern and easy to read in a classroom; 16:9; large text; one chart per slide; consistent colours; plenty of white space.",
    "6. Label every chart clearly, with percentages and the number of respondents (n) where given.",
    "",
    `Presentation title: ${plan.title}`,
    "",
  ];
  plan.slides.forEach((s, i) => {
    lines.push("─".repeat(56), `SLIDE ${i + 1} — ${KIND_LABEL[s.kind].toUpperCase()}`, `Title: ${s.title}`);
    const f = s.ref ? evidenceFor(s.ref) : null;
    if (s.ref && f?.evidence) {
      lines.push(`Visual: ${chartHint(f)}`, "Chart data (exact):", ...formatTable(tableOf(f)));
    } else if (s.ref) {
      lines.push("Visual: (this result can no longer be calculated — leave a placeholder)");
    }
    if (s.content.length > 0) {
      lines.push(s.kind === "conclusion" ? "On-slide text (short list of the results covered):" : "On-slide text:");
      for (const c of s.content) lines.push(`  - ${c}`);
    }
    lines.push("");
  });
  return lines.join("\n");
}
