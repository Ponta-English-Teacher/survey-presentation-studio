/**
 * Automatic comparisons, calculated by the existing analysis engine.
 *
 * Students never choose variables. The app calculates every sensible pair of
 * questions (grouping question × other question), merges long scales into a
 * few readable groups (e.g. "Daily / Several times a week" vs "Once a week" vs
 * "Never / Rarely"), scores each pair by how large its differences are, and
 * hands the most promising ones to the AI, which decides which are meaningful
 * for the research question. Every number comes from here, never from the AI.
 */
import { answerLabel, describeQuestion, describeValues, normalizeKey } from "../engine";
import type { GroupComparison, Question, QuestionAnalysis, SurveyDataset } from "../engine";
import { scaleHalves } from "../presentation-coach/evidence";

export interface GroupSpec {
  label: string;
  /** Answer labels of the grouping question that belong to this group. */
  members: string[];
}

export interface ComparisonSpec {
  /** "C1", "C2", … (stable for the same data). */
  id: string;
  groupHeader: string;
  targetHeader: string;
  groups: GroupSpec[];
}

export interface Candidate {
  spec: ComparisonSpec;
  comparison: GroupComparison;
  /** Largest difference between groups, in percentage points (or scaled for averages). */
  score: number;
}

/** A comparison the students chose themselves in the Data Explorer ("Include this comparison in the AI advice"). */
export interface ChosenComparison {
  groupHeader: string;
  targetHeader: string;
}

/** At most this many chosen comparisons are sent to the AI. */
export const MAX_CHOSEN = 5;

/** Graph settings for one comparison (display only). */
export interface DisplaySetting {
  chart: "stacked" | "grouped";
  combine: boolean;
}

export const pairKey = (c: ChosenComparison) => `${c.groupHeader}\u0000${c.targetHeader}`;

export const sameChosen = (a: ChosenComparison, b: ChosenComparison) => a.groupHeader === b.groupHeader && a.targetHeader === b.targetHeader;

/** Groups exactly as in the Data Explorer: every answer given is its own group. */
export function answerGroups(dataset: SurveyDataset, header: string): GroupSpec[] | null {
  const q = dataset.questions.find((x) => x.header === header);
  if (!q || (q.type !== "single_choice" && q.type !== "ordinal")) return null;
  const present = usedLabels(describeQuestion(dataset, q)).filter((l) => l.count > 0);
  return present.length >= 2 ? present.map((l) => ({ label: l.label, members: [l.label] })) : null;
}

/** Groups smaller than this are not used to judge how interesting a comparison is (they are still shown). */
const MIN_GROUP = 5;
/** How many comparisons are calculated and offered to the AI. */
export const MAX_CANDIDATES = 24;

/** Differences between small groups count for less: 5 vs 5 people → ×0.5, 20 vs 20 → ×0.8. */
function sizeWeight(a: number, b: number): number {
  const m = Math.min(a, b);
  return m / (m + 5);
}

function usedLabels(a: QuestionAnalysis): { label: string; count: number }[] {
  return a.stats.kind === "categorical" ? a.stats.options.map((o) => ({ label: o.label, count: o.count })) : [];
}

function joinLabels(labels: string[], numeric: boolean): string {
  if (numeric) {
    const nums = labels.map(Number);
    return labels.length === 1 ? `Rated ${labels[0]}` : `Rated ${Math.min(...nums)}–${Math.max(...nums)}`;
  }
  return labels.join(" / ");
}

/** How respondents are split by a grouping question, or null if it cannot form useful groups. */
export function groupingFor(q: Question, a: QuestionAnalysis): GroupSpec[] | null {
  if (q.type !== "single_choice" && q.type !== "ordinal") return null;
  const levels = usedLabels(a);
  const present = levels.filter((l) => l.count > 0);
  if (present.length < 2) return null;

  if (q.type === "ordinal" && levels.length >= 4) {
    // Long scales: lower end / middle / upper end, so groups are large enough to compare.
    const { lower, middle, upper } = scaleHalves(levels.map((l) => l.label));
    const parts = [upper, middle ? [middle] : [], lower].filter((p) => p.length > 0);
    const groups = parts
      .map((members) => ({ label: joinLabels([...members].reverse(), !!q.numericCoded), members }))
      .filter((g) => g.members.some((m) => (levels.find((l) => l.label === m)?.count ?? 0) > 0));
    return groups.length >= 2 ? groups : null;
  }
  if (present.length > 6) return null;
  return present.map((l) => ({ label: l.label, members: [l.label] }));
}

const PROFILE = /\b(gender|sex|age|year|grade|faculty|major|department|nationality|club|job|part[-\s]?time|live|living)\b/i;
const BEHAVIOUR = /\bhow often\b|\bfrequency\b|\bhow many times\b|\bhow much time\b|\bmainly\b|\bmost often\b/i;

/** Which side of a comparison a question suits as the grouping question (higher = better as groups). */
export function groupPreference(q: Question): number {
  if (PROFILE.test(q.header)) return 3;
  if (BEHAVIOUR.test(q.header)) return 2;
  if (q.type === "ordinal" && q.numericCoded) return 0; // ratings are usually the result being compared
  return 1;
}

/** Calculates one comparison with the engine (the target described separately for each group). */
export function computeComparison(dataset: SurveyDataset, spec: Omit<ComparisonSpec, "id">): GroupComparison | null {
  const group = dataset.questions.find((q) => q.header === spec.groupHeader);
  const target = dataset.questions.find((q) => q.header === spec.targetHeader);
  if (!group || !target) return null;
  const overall = describeQuestion(dataset, target);
  const labelOrder = overall.stats.kind === "categorical" || overall.stats.kind === "multiple" ? overall.stats.options.map((o) => o.label) : undefined;
  let inAnyGroup = 0;
  const groups = spec.groups.map((g) => {
    const keys = new Set(g.members.map(normalizeKey));
    const rows = dataset.rows.filter((r) => {
      const l = answerLabel(group, r[group.header]);
      return l !== null && keys.has(normalizeKey(l));
    });
    inAnyGroup += rows.length;
    return { label: g.label, size: rows.length, analysis: describeValues(target, rows.map((r) => r[target.header]), { labelOrder }) };
  });
  return { group, target, respondents: dataset.rows.length, groupMissing: dataset.rows.length - inAnyGroup, groups };
}

function share(count: number, total: number): number {
  return total > 0 ? (count / total) * 100 : 0;
}

/** Largest difference between groups (percentage points; averages are scaled to a 0–100 range). */
export function interestScore(c: GroupComparison): number {
  const groups = c.groups.filter((g) => g.analysis.basis.valid >= MIN_GROUP);
  if (groups.length < 2) return 0;
  const first = groups[0].analysis.stats;
  let best = 0;
  if (first.kind === "categorical" || first.kind === "multiple") {
    const labels = first.options.map((o) => o.label);
    const sets: string[][] = labels.map((l) => [l]);
    if (first.kind === "categorical" && first.ordered && labels.length >= 3) {
      const h = scaleHalves(labels);
      sets.push(h.upper, h.lower);
    }
    for (const set of sets) {
      const pcts = groups.map((g) => {
        const s = g.analysis.stats;
        const opts = s.kind === "categorical" || s.kind === "multiple" ? s.options : [];
        return share(opts.filter((o) => set.includes(o.label)).reduce((t, o) => t + o.count, 0), g.analysis.basis.valid);
      });
      for (let i = 0; i < groups.length; i++)
        for (let j = i + 1; j < groups.length; j++)
          best = Math.max(best, Math.abs(pcts[i] - pcts[j]) * sizeWeight(groups[i].analysis.basis.valid, groups[j].analysis.basis.valid));
    }
  } else if (first.kind === "numeric") {
    const means = groups.map((g) => (g.analysis.stats.kind === "numeric" ? g.analysis.stats.summary?.mean ?? 0 : 0));
    const all = groups.flatMap((g) => (g.analysis.stats.kind === "numeric" && g.analysis.stats.summary ? [g.analysis.stats.summary.min, g.analysis.stats.summary.max] : []));
    const range = Math.max(...all) - Math.min(...all) || 1;
    const n = Math.min(...groups.map((g) => g.analysis.basis.valid));
    best = ((Math.max(...means) - Math.min(...means)) / range) * 100 * sizeWeight(n, n);
  }
  return Math.round(best * 10) / 10;
}

/**
 * The most promising comparisons for this survey: every grouping question ×
 * every other closed question, one direction per pair, ranked by difference.
 */
export function candidateComparisons(dataset: SurveyDataset, max = MAX_CANDIDATES): Candidate[] {
  const analyses = new Map(dataset.questions.map((q) => [q.header, describeQuestion(dataset, q)]));
  const targets = dataset.questions.filter((q) => q.type !== "metadata" && q.type !== "open_ended");
  const all: { spec: Omit<ComparisonSpec, "id">; comparison: GroupComparison; score: number }[] = [];
  for (const g of dataset.questions) {
    const groups = groupingFor(g, analyses.get(g.header)!);
    if (!groups) continue;
    for (const t of targets) {
      if (t.header === g.header) continue;
      const spec = { groupHeader: g.header, targetHeader: t.header, groups };
      const comparison = computeComparison(dataset, spec);
      if (!comparison) continue;
      const score = interestScore(comparison);
      if (score > 0) all.push({ spec, comparison, score });
    }
  }
  // One direction per pair. Students think "frequent users vs occasional users", so background and
  // behaviour questions are preferred as groups and opinions/ratings as the result being compared.
  const pref = (header: string) => groupPreference(dataset.questions.find((q) => q.header === header)!);
  const byPair = new Map<string, (typeof all)[number]>();
  for (const c of all) {
    const key = [c.spec.groupHeader, c.spec.targetHeader].sort().join("\u0000");
    const prev = byPair.get(key);
    if (!prev) {
      byPair.set(key, c);
      continue;
    }
    const better = pref(c.spec.groupHeader) - pref(prev.spec.groupHeader) || c.score - prev.score;
    const score = Math.max(c.score, prev.score);
    byPair.set(key, better > 0 ? { ...c, score } : { ...prev, score });
  }
  return [...byPair.values()]
    .sort((a, b) => b.score - a.score || a.spec.groupHeader.localeCompare(b.spec.groupHeader))
    .slice(0, max)
    .map((c, i) => ({ ...c, spec: { id: `C${i + 1}`, ...c.spec } }));
}
