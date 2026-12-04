/**
 * Claim-level checking of numbers in coach sentences.
 *
 * A number is accepted only when it matches the evidence in the right way:
 *   - "X of Y" / "X out of Y"   → a real count with that denominator
 *   - "P%"                      → a real percentage, for the answer / group
 *                                 named in the same clause
 *   - "P percentage points"     → a real difference between two groups
 *   - any other number          → a number that appears in the evidence
 * There is no free pass for small numbers: "3 respondents" must be true.
 */
import { num } from "../explorer/findings";
import { scaleHalves } from "./evidence";
import type { ComparisonSummary, QuestionSummary } from "./types";

/** One verified fact: `count` of `denom` (= `percent`), for an answer (labels) and/or a group. */
export interface Atom {
  group?: string;
  labels: string[];
  count?: number;
  denom?: number;
  percent?: number;
}

export interface EvidenceIndex {
  atoms: Atom[];
  /** Differences between groups, in percentage points. */
  points: number[];
  /** Percentages written in evidence texts that are not tied to an answer (e.g. "more than 100%"). */
  textPercents: number[];
  /** Plain numbers that may be mentioned (counts, averages, numbers inside question text, …). */
  values: number[];
  groupLabels: string[];
  answerLabels: string[];
  /** Text (question wording, research question) ignored when looking for claims and labels. */
  masks: string[];
}

export function emptyIndex(): EvidenceIndex {
  return { atoms: [], points: [], textPercents: [], values: [], groupLabels: [], answerLabels: [], masks: [] };
}

export function mergeIndexes(...parts: EvidenceIndex[]): EvidenceIndex {
  const out = emptyIndex();
  for (const p of parts) {
    out.atoms.push(...p.atoms);
    out.points.push(...p.points);
    out.textPercents.push(...p.textPercents);
    out.values.push(...p.values);
    out.groupLabels.push(...p.groupLabels);
    out.answerLabels.push(...p.answerLabels);
    out.masks.push(...p.masks);
  }
  return out;
}

const NUMBER = String.raw`\d+(?:[.,]\d+)*`;
const parse = (raw: string) => Number(raw.replace(/,/g, ""));

/** Equal as written, allowing the usual roundings (57.142 → 57.1 or 57; 2.4567 → 2.46). */
export function sameNumber(written: number, exact: number): boolean {
  if (written === exact) return true;
  return [0, 1, 2].some((d) => {
    const f = Math.pow(10, d);
    return written === Math.round(exact * f) / f;
  });
}

function percentOf(count: number, total: number): number {
  return total > 0 ? (count / total) * 100 : 0;
}

// ── Building the index ────────────────────────────────────────────────────────

/** Numbers that appear in free text (facts, question wording, written answers). */
export function addTexts(idx: EvidenceIndex, texts: string[]): EvidenceIndex {
  const re = new RegExp(`(${NUMBER})(\\s*(%|percent\\b|percentage points?\\b))?`, "gi");
  for (const t of texts) {
    if (!t) continue;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      const v = parse(m[1]);
      if (!Number.isFinite(v)) continue;
      idx.values.push(v);
      const unit = (m[3] ?? "").toLowerCase();
      if (unit.startsWith("percentage")) idx.points.push(v);
      else if (unit) idx.textPercents.push(v);
    }
  }
  return idx;
}

function addNumeric(idx: EvidenceIndex, s: { n: number; mean: number; median: number; min: number; max: number } | undefined) {
  if (!s) return;
  idx.values.push(s.n, s.mean, s.median, s.min, s.max, Number(num(s.mean)), Number(num(s.median)));
}

function addOptions(idx: EvidenceIndex, options: QuestionSummary["options"], valid: number, ordered: boolean | undefined, group?: string) {
  if (!options) return;
  for (const o of options) idx.atoms.push({ group, labels: [o.label], count: o.count, denom: valid, percent: o.percent });
  if (ordered && options.length >= 3) {
    const { lower, middle, upper } = scaleHalves(options);
    for (const part of [lower, upper]) {
      const count = part.reduce((s, o) => s + o.count, 0);
      idx.atoms.push({ group, labels: part.map((o) => o.label), count, denom: valid, percent: percentOf(count, valid) });
    }
    if (middle) idx.atoms.push({ group, labels: [middle.label], count: middle.count, denom: valid, percent: middle.percent });
  } else if (options.length >= 2) {
    const [a, b] = [...options].sort((x, y) => y.count - x.count);
    idx.atoms.push({ group, labels: [a.label, b.label], count: a.count + b.count, denom: valid, percent: percentOf(a.count + b.count, valid) });
  }
}

export function indexQuestion(qs: QuestionSummary, idx: EvidenceIndex = emptyIndex()): EvidenceIndex {
  idx.atoms.push({ labels: [], count: qs.valid, denom: qs.respondents, percent: percentOf(qs.valid, qs.respondents) });
  addOptions(idx, qs.options, qs.valid, qs.ordered);
  addNumeric(idx, qs.numeric);
  idx.answerLabels.push(...(qs.options ?? []).map((o) => o.label));
  idx.masks.push(qs.header);
  addTexts(idx, [qs.header, ...qs.facts, ...qs.highlights, ...(qs.responses ?? [])]);
  idx.values.push(qs.valid, qs.respondents);
  return idx;
}

export function indexComparison(c: ComparisonSummary, idx: EvidenceIndex = emptyIndex()): EvidenceIndex {
  const groups = c.groups.filter((g) => g.valid > 0);
  for (const g of c.groups) {
    idx.atoms.push({ group: g.label, labels: [], count: g.valid, denom: g.size });
    idx.values.push(g.size, g.valid);
    addOptions(idx, g.options, g.valid, c.targetType === "ordinal", g.label);
    addNumeric(idx, g.numeric);
  }
  // Differences between groups (percentage points), for every answer and pair of groups.
  const labels = groups[0]?.options?.map((o) => o.label) ?? [];
  const sets: string[][] = labels.map((l) => [l]);
  if (c.targetType === "ordinal" && labels.length >= 3) sets.push(scaleHalves(labels).upper, scaleHalves(labels).lower);
  for (const set of sets) {
    const pcts = groups.map((g) => percentOf((g.options ?? []).filter((o) => set.includes(o.label)).reduce((s, o) => s + o.count, 0), g.valid));
    for (let i = 0; i < pcts.length; i++) for (let j = i + 1; j < pcts.length; j++) idx.points.push(Math.abs(pcts[i] - pcts[j]));
  }
  const means = groups.filter((g) => g.numeric).map((g) => g.numeric!.mean);
  for (let i = 0; i < means.length; i++) for (let j = i + 1; j < means.length; j++) idx.values.push(Math.abs(means[i] - means[j]));

  idx.groupLabels.push(...c.groups.map((g) => g.label));
  idx.answerLabels.push(...labels);
  idx.masks.push(c.groupHeader, c.targetHeader);
  addTexts(idx, [c.groupHeader, c.targetHeader]);
  return idx;
}

// ── Checking a sentence ───────────────────────────────────────────────────────

export type ClaimProblem = "number" | "denominator" | "category";

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentions(text: string, label: string): boolean {
  const l = label.trim();
  if (!l || /^\d+(\.\d+)?$/.test(l)) return false; // "1"–"5" ratings collide with numbers
  // Flexible spacing around "/" and between words ("daily/several times a week" = "Daily / Several times a week").
  const pattern = l
    .split(/\s*\/\s*/)
    .map((part) => part.split(/[\s-]+/).map(escapeRe).join("[\\s-]+"))
    .join("\\s*/\\s*");
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "iu").test(text);
}

/** Rating values named in a clause, e.g. "rated trust as 3" → ["3"], "rated it 4 or 5" → ["4", "5"]. */
function ratingMentions(clause: string): string[] | null {
  const m = /\b(?:rated?|rating|ratings|scored?|gave(?: it)?|chose|selected)\b[^.;,%]{0,40}?(?<![\d.])([1-9])(?:\s*(?:or|and|to|–|-)\s*([1-9]))?(?![\d%]|\.\d)/i.exec(clause);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] !== undefined ? Number(m[2]) : a;
  const out: string[] = [];
  for (let v = Math.min(a, b); v <= Math.max(a, b); v++) out.push(String(v));
  return out;
}

/** Blanks out masked text (keeping positions), longest first. */
function applyMasks(text: string, masks: string[]): string {
  let out = text;
  for (const m of [...new Set(masks)].filter((x) => x && x.length > 3).sort((a, b) => b.length - a.length)) {
    out = out.split(m).join(" ".repeat(m.length));
  }
  return out;
}

/** Clause boundaries: a claim's answer / group must be named in its own clause. */
const CLAUSE_BREAK = /[.?!](?=\s)|;|:|,\s*(?=(?:compared with|while|whereas|and|but)\b)|\bcompared (?:with|to)\b|\bthan\b|\bvs\.?(?=\s)|\bversus\b/gi;

function clauses(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start = 0;
  let m: RegExpExecArray | null;
  const re = new RegExp(CLAUSE_BREAK.source, "gi");
  while ((m = re.exec(text))) {
    out.push({ start, end: m.index });
    start = m.index + Math.max(1, m[0].length);
  }
  out.push({ start, end: text.length });
  return out;
}

function matchesCategory(candidates: Atom[], clause: string, idx: EvidenceIndex): boolean {
  // A merged group may be shortened ("Daily/Several-times users" for "Daily / Several times a week"):
  // naming its first part is enough.
  const groups = [...new Set(idx.groupLabels)].filter((g) => mentions(clause, g) || (g.includes(" / ") && mentions(clause, g.split(" / ")[0])));
  // A label that names a group (e.g. "Male" in a comparison by gender) counts as a group, not an answer.
  // Words that are only part of a named group (e.g. "Daily" in "Daily / Several times a week") are not answers.
  const groupText = groups.join(" | ");
  const answers = [...new Set(idx.answerLabels)].filter((a) => !groups.includes(a) && mentions(clause, a) && !mentions(groupText, a));
  // Ratings named in the clause: all of them, and those that are not just a group name ("Rated 1–2").
  const rating = ratingMentions(clause);
  const ratingGroups = groups.filter((g) => /^Rated\s/i.test(g));
  let withoutGroups = clause;
  for (const g of ratingGroups) withoutGroups = withoutGroups.replace(new RegExp(escapeRe(g).replace(/\s+/g, "\\s+"), "gi"), " ");
  const answerRating = ratingMentions(withoutGroups);
  const same = (a: Atom, r: string[] | null) => !!r && a.labels.length === r.length && a.labels.every((l) => r.includes(l));
  return candidates.some((a) => {
    const numeric = a.labels.length > 0 && a.labels.every((l) => /^\d$/.test(l));
    const inGroup = a.group !== undefined && groups.includes(a.group);
    // "rated 4–5" may describe answers even though "Rated 4–5" is also a group name elsewhere.
    const ratingWordsOnly = groups.length > 0 && groups.length === ratingGroups.length;
    if (groups.length > 0 && a.group !== undefined && !inGroup && !(ratingWordsOnly && numeric && same(a, rating))) {
      // "Yes" can be a group in one comparison and the answer in another.
      if (!groups.some((g) => a.labels.includes(g))) return false;
    }
    if (answers.length > 0 && a.labels.length > 0 && !a.labels.some((l) => answers.includes(l))) return false;
    // "rated trust as 3" must be about the answer 3, not about 4–5.
    if (numeric) {
      const r = inGroup ? answerRating : rating;
      if (r && !same(a, r)) return false;
    }
    return true;
  });
}

/** Returns the first problem found in `text`, or null when every number is supported. */
export function checkClaims(text: string, idx: EvidenceIndex): ClaimProblem | null {
  const masked = applyMasks(text, idx.masks);
  const parts = clauses(masked);
  const clauseAt = (pos: number) => {
    const c = parts.find((p) => pos >= p.start && pos < p.end) ?? parts[parts.length - 1];
    return masked.slice(c.start, c.end);
  };
  const re = new RegExp(
    `(${NUMBER})(\\s*(%|percent\\b|percentage points?\\b))?(?:\\s+(?:of|out of)\\s+(?:our\\s+|the\\s+|all\\s+)?(${NUMBER})\\b)?`,
    "gi"
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(masked))) {
    // Skip numbers that are part of a word or label such as "Q3" or "1st".
    const before = masked[m.index - 1] ?? " ";
    const after = masked[m.index + m[1].length] ?? " ";
    if (/\p{L}/u.test(before) || /\p{L}/u.test(after)) continue;
    const value = parse(m[1]);
    const unit = (m[3] ?? "").toLowerCase();
    const denom = m[4] !== undefined ? parse(m[4]) : undefined;
    const clause = clauseAt(m.index);

    if (unit.startsWith("percentage")) {
      if (!idx.points.some((p) => sameNumber(value, p))) return "number";
      continue;
    }
    if (unit) {
      const candidates = idx.atoms.filter(
        (a) => a.percent !== undefined && sameNumber(value, a.percent) && (denom === undefined || a.denom === denom)
      );
      if (candidates.length === 0) {
        if (denom === undefined && idx.textPercents.some((p) => sameNumber(value, p))) continue;
        return "number";
      }
      if (!matchesCategory(candidates, clause, idx)) return "category";
      continue;
    }
    if (denom !== undefined) {
      const candidates = idx.atoms.filter((a) => a.count === value && a.denom === denom);
      if (candidates.length === 0) return "denominator";
      if (!matchesCategory(candidates, clause, idx)) return "category";
      continue;
    }
    if (idx.values.some((v) => sameNumber(value, v)) || idx.atoms.some((a) => a.count === value || a.denom === value)) continue;
    return "number";
  }
  return null;
}
