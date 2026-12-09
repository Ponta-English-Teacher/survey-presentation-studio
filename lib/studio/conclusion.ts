/**
 * The conclusion slide, built from results the app already has (no AI request).
 * buildConclusion (at the end of this file) is the current, short version.
 * Background of the previous version:
 * the AI's checked findings (their evidence lines and sentences passed the
 * number checker), the comparisons the students chose (numbers calculated by
 * the app), the research question and the hypothesis verdict.
 *
 * Slide: short bullet points. Narration: a fuller spoken explanation.
 * Explanations stay possibilities; nothing here claims a cause.
 */
import type { SurveyDataset } from "../engine";
import { pct } from "../explorer/findings";
import { scaleHalves } from "../presentation-coach/evidence";
import type { ResearchContext } from "../research-context";
import {
  answerGroups,
  computeComparison,
  type ChosenComparison,
} from "../advice/comparisons";
import type { AdviceFinding, AdviceResult } from "../advice/types";
import { presentedVerdict, researchFit } from "../research-fit";

export interface Conclusion {
  bullets: string[];
  narration: string;
}

const MAX_FINDINGS = 3;

const VERDICT_BULLET: Record<string, string> = {
  supported: "Our hypothesis was supported",
  "partly supported": "Our hypothesis was partly supported",
  "not supported": "Our hypothesis was not supported",
  mixed: "The results for our hypothesis were mixed",
};
const VERDICT_SPOKEN: Record<string, string> = {
  supported: "Our data supports this hypothesis.",
  "partly supported": "Our data partly supports this hypothesis.",
  "not supported": "Our data does not support this hypothesis.",
  mixed: "Our data gives a mixed picture for this hypothesis.",
};

const sentence = (t: string) => {
  const s = t.trim().replace(/\s+/g, " ");
  return s && !/[.!?]$/.test(s) ? `${s}.` : s;
};
const firstSentence = (t: string) => t.trim().split(/(?<=[.!?])\s+/)[0] ?? "";
const pairOf = (g: string, t: string) => [g, t].sort().join("\u0000");

/** One short, exact line for a chosen comparison: the share at the upper end (or the top answer) in each group. */
export function comparisonSummaryLine(
  dataset: SurveyDataset,
  c: ChosenComparison,
): string | null {
  const groups = answerGroups(dataset, c.groupHeader);
  const cmp = groups && computeComparison(dataset, { ...c, groups });
  if (!cmp || cmp.groups.length < 2) return null;
  const first = cmp.groups[0].analysis.stats;
  if (first.kind !== "categorical" && first.kind !== "multiple") return null;
  const labels = first.options.map((o) => o.label);
  const ordered =
    first.kind === "categorical" && first.ordered && labels.length >= 3;
  const set = ordered
    ? scaleHalves(labels).upper
    : [[...first.options].sort((a, b) => b.count - a.count)[0]?.label ?? ""];
  const what = ordered
    ? cmp.target.numericCoded
      ? `rated ${set.join(" or ")}`
      : set.join(" or ")
    : `chose "${set[0]}"`;
  const parts = cmp.groups.map((g) => {
    const s = g.analysis.stats;
    const opts =
      s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
    const n = g.analysis.basis.valid;
    const k = opts
      .filter((o) => set.includes(o.label))
      .reduce((t, o) => t + o.count, 0);
    return `${g.label} ${k} of ${n} (${pct(n > 0 ? (k / n) * 100 : 0)})`;
  });
  return `${c.targetHeader} by ${c.groupHeader}: ${what} — ${parts.join(" vs ")}`;
}

/** The numbers part of a summary line ("rated 4 or 5 — A 6 of 23 (26.1%) vs B 1 of 30 (3.3%)"). */
const numbersPart = (line: string) => line.slice(line.lastIndexOf(": ") + 2);

/** The most important findings: those about a chosen comparison first, then in the AI's order (most important first). */
function keyFindings(
  advice: AdviceResult,
  chosen: ChosenComparison[],
): AdviceFinding[] {
  const chosenIds = new Set(
    advice.comparisons
      .filter((c) =>
        chosen.some(
          (x) =>
            pairOf(x.groupHeader, x.targetHeader) ===
            pairOf(c.groupHeader, c.targetHeader),
        ),
      )
      .map((c) => c.id),
  );
  const aboutChosen = advice.findings.filter((f) =>
    f.graphs.some((g) => chosenIds.has(g)),
  );
  const rest = advice.findings.filter((f) => !aboutChosen.includes(f));
  return [...aboutChosen, ...rest]
    .filter((f) => f.evidence.length > 0 || f.whatWeCanSay.length > 0)
    .slice(0, MAX_FINDINGS);
}

/** The previous (long) conclusion, kept only to recognise unchanged older slides so they can be upgraded. */
export function conclusionV1({
  dataset,
  advice,
  researchContext,
  chosenComparisons,
}: {
  dataset: SurveyDataset;
  advice: AdviceResult;
  researchContext: ResearchContext;
  chosenComparisons: ChosenComparison[];
}): Conclusion {
  const rq = researchContext.researchQuestion?.trim();
  const hyp = researchContext.hypothesis?.trim();
  const ai = advice.source === "ai"; // practice-mode overview text is only an example, not a summary
  const top = keyFindings(advice, chosenComparisons);

  // The comparisons the students chose, always summarised with the app's exact numbers.
  // A key finding about one of them gives it its headline.
  const findingFor = (c: ChosenComparison) =>
    top.find((f) =>
      f.graphs.some((id) =>
        advice.comparisons.some(
          (x) =>
            x.id === id &&
            pairOf(x.groupHeader, x.targetHeader) ===
              pairOf(c.groupHeader, c.targetHeader),
        ),
      ),
    );
  const chosenLines = chosenComparisons
    .map((c) => ({
      c,
      line: comparisonSummaryLine(dataset, c),
      finding: findingFor(c),
    }))
    .filter(
      (
        x,
      ): x is {
        c: ChosenComparison;
        line: string;
        finding: AdviceFinding | undefined;
      } => !!x.line,
    )
    .slice(0, 2);
  const chosenFindings = new Set(
    chosenLines.map((x) => x.finding).filter(Boolean),
  );
  const extra = chosenLines.filter((x) => !x.finding).map((x) => x.line);

  // ── Slide: concise bullet points.
  const bullets: string[] = [];
  if (ai && advice.overview.trim())
    bullets.push(firstSentence(advice.overview).replace(/[.]$/, ""));
  for (const x of chosenLines)
    if (x.finding)
      bullets.push(
        `${x.finding.title.replace(/[.]$/, "")}: ${numbersPart(x.line)}`,
      );
  for (const f of top) {
    if (chosenFindings.has(f)) continue;
    bullets.push(
      f.evidence[0]
        ? `${f.title.replace(/[.]$/, "")}: ${f.evidence[0].replace(/[.]$/, "")}`
        : f.title.replace(/[.]$/, ""),
    );
  }
  bullets.push(...extra);
  const verdict = advice.hypothesis.verdict;
  if (hyp && VERDICT_BULLET[verdict]) bullets.push(VERDICT_BULLET[verdict]);

  // ── Narration: the fuller explanation, using checked sentences only.
  const say: string[] = [];
  if (rq) say.push(`Our research question was: ${sentence(rq)}`);
  if (ai && advice.overview.trim()) say.push(sentence(advice.overview));
  const observations = top
    .map(
      (f) =>
        f.whatWeCanSay.find((s) => s.kind === "observation")?.text ??
        f.evidence[0],
    )
    .filter(Boolean) as string[];
  if (observations.length)
    say.push(
      `Our main findings were these. ${observations.map(sentence).join(" ")}`,
    );
  if (chosenLines.length)
    say.push(
      `In the comparisons we chose: ${chosenLines.map((x) => sentence(x.line)).join(" ")}`,
    );
  if (hyp) {
    say.push(`Our hypothesis was: ${sentence(hyp)}`);
    if (VERDICT_SPOKEN[verdict]) say.push(VERDICT_SPOKEN[verdict]);
    if (advice.hypothesis.explanation.trim())
      say.push(sentence(advice.hypothesis.explanation));
  }
  const meaning = top
    .map((f) => f.whatWeCanSay.find((s) => s.kind === "interpretation")?.text)
    .find(Boolean);
  if (meaning)
    say.push(
      `Overall, ${sentence(meaning.charAt(0).toLowerCase() + meaning.slice(1))}`,
    );
  say.push(
    "These results describe the people in our survey; they show patterns, and other explanations are possible.",
  );

  return { bullets: bullets.slice(0, 6), narration: say.join(" ") };
}

// ── Current conclusion: short, overall, English only ────────────────────────

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/;
/** Text a slide or a spoken conclusion can use: English only, no quoted question wording or internal ids. */
const presentable = (t: string | undefined): t is string =>
  !!t &&
  t.trim().length > 0 &&
  !CJK.test(t) &&
  !/["“”]/.test(t) &&
  !/\b(q\d+|C\d+|R\d+)\b/.test(t);
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const noFinalStop = (t: string) => t.trim().replace(/[.]+$/, "");

const VERDICT_SHORT: Record<string, string> = {
  supported: "Our hypothesis was supported.",
  "partly supported": "Our hypothesis was partly supported.",
  "not supported": "Our hypothesis was not supported.",
  mixed: "The results for our hypothesis were mixed.",
};

/**
 * Short conclusion: 3–4 bullet points that summarise what we learned (no
 * detailed numbers — those are on earlier slides), and a 60–100 word
 * narration. Findings about the comparisons the students chose come first.
 * A hypothesis that does not fit the survey is left out (the app shows a
 * separate warning instead); it is never called "not supported".
 */
export function buildConclusion({
  dataset,
  advice,
  researchContext,
  chosenComparisons,
}: {
  dataset: SurveyDataset;
  advice: AdviceResult;
  researchContext: ResearchContext;
  chosenComparisons: ChosenComparison[];
}): Conclusion {
  const fit = researchFit(dataset, researchContext, advice);
  const verdict = presentedVerdict(advice, fit);
  const hasHypothesis =
    !!researchContext.hypothesis?.trim() && !!VERDICT_SHORT[verdict];
  const ai = advice.source === "ai";
  const overview = ai ? advice.overview : "";
  const overviewSentences = overview
    .split(/(?<=[.!?])\s+|(?<=[。！？])\s*/)
    .map((x) => x.trim())
    .filter(presentable);
  const top = keyFindings(advice, chosenComparisons).filter((f) =>
    presentable(f.title),
  );

  // ── Slide: 3–4 short bullet points.
  const bullets: string[] = [];
  if (overviewSentences[0]) bullets.push(noFinalStop(overviewSentences[0]));
  for (const f of top) {
    if (bullets.length >= (hasHypothesis ? 3 : 4)) break;
    bullets.push(noFinalStop(f.title));
  }
  if (hasHypothesis) bullets.push(noFinalStop(VERDICT_SHORT[verdict]));
  if (bullets.length === 0)
    bullets.push(
      "Our survey shows clear patterns in how our respondents answered",
    );

  // ── Narration: about 60–100 words, what we learned (no list of every finding).
  const meaning = top
    .map((f) => f.whatWeCanSay.find((x) => x.kind === "interpretation")?.text)
    .find(presentable);
  const candidates = [
    // Only promise "what we learned" when there is something to say; otherwise a plain summary.
    overviewSentences.length || top.length || hasHypothesis || meaning
      ? "To conclude, here is what we learned from our survey."
      : "To conclude, our survey shows clear patterns in how our respondents answered.",
    ...overviewSentences.slice(0, 2).map(sentence),
    ...(overviewSentences.length === 0
      ? top
          .slice(0, 2)
          .map((f) =>
            sentence(
              `We found that ${f.title.charAt(0).toLowerCase()}${f.title.slice(1)}`,
            ),
          )
      : []),
    ...(hasHypothesis ? [VERDICT_SHORT[verdict]] : []),
    ...(meaning ? [sentence(meaning)] : []),
    "These are patterns among our respondents, and other explanations are possible.",
  ];
  const out: string[] = [];
  for (const c of candidates) {
    if (words([...out, c].join(" ")) > 100 && out.length >= 2) continue;
    out.push(c);
  }
  return { bullets: bullets.slice(0, 4), narration: out.join(" ") };
}
