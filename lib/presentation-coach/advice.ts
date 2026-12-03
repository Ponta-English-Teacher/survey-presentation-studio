/**
 * Turns a raw coach response (from the AI or the mock) into checked advice.
 *
 *  - Unknown ids are dropped; comparisons must be possible in the engine.
 *  - Each sentence may only use numbers from the evidence it talks about.
 *  - Discouraging or causal sentences are dropped (see guard.ts).
 *  - If the AI leaves a selected finding with too little to say, the
 *    deterministic mock fills the gap, so every finding gets talking points.
 */
import type { FindingRef } from "../explorer/findings";
import { canGroupBy, findingId } from "../explorer/findings";
import { addTexts, emptyIndex, indexComparison, indexQuestion, mergeIndexes, type EvidenceIndex } from "./claims";
import { checkStatement, classifyStatement } from "./guard";
import type {
  CoachAdvice,
  CoachFindingInput,
  CoachRequest,
  CoachStatement,
  QuestionSummary,
  RawCoachResponse,
  RecommendedFinding,
  StoryStep,
  SuggestedComparison,
  TalkingPoints,
} from "./types";

export const MAX_TEXT = 500;
export const MAX_STATEMENTS = 8;
export const MIN_STATEMENTS = 2;
export const MAX_COMPARISONS = 4;

function clean(text: unknown): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) : "";
}

function contextIndex(req: CoachRequest): EvidenceIndex {
  const c = req.context;
  const idx = addTexts(emptyIndex(), [c.topic, c.researchQuestion, c.hypothesis]);
  idx.masks.push(c.topic, c.researchQuestion, c.hypothesis);
  idx.values.push(req.respondents);
  return idx;
}

/** Evidence for one question (recommendations, comparison reasons). */
export function questionEvidence(qs: QuestionSummary, req: CoachRequest): EvidenceIndex {
  return mergeIndexes(indexQuestion(qs), contextIndex(req));
}

/** Evidence for one selected finding: only its own numbers (plus the questions it is about). */
export function findingEvidence(f: CoachFindingInput, req: CoachRequest): EvidenceIndex {
  const parts = [contextIndex(req), addTexts(emptyIndex(), [f.title, ...f.facts, ...f.highlights])];
  if (f.question) parts.push(indexQuestion(f.question));
  if (f.comparison) {
    parts.push(indexComparison(f.comparison));
    for (const qs of req.questions) {
      if (qs.header === f.comparison.groupHeader || qs.header === f.comparison.targetHeader) parts.push(indexQuestion(qs));
    }
  }
  return mergeIndexes(...parts);
}

/** Evidence any general sentence (overview, story) may use. */
function globalEvidence(req: CoachRequest): EvidenceIndex {
  const idx = mergeIndexes(
    contextIndex(req),
    ...req.questions.map((q) => indexQuestion(q)),
    ...req.findings.map((f) => findingEvidence(f, req))
  );
  idx.values.push(req.findings.length, req.questions.length);
  return idx;
}

export interface NormalizeOptions {
  source: "mock" | "ai";
  /** Used to fill gaps the AI left (normally the mock response for the same request). */
  fallback?: RawCoachResponse;
  now?: Date;
}

export function normalizeAdvice(raw: Partial<RawCoachResponse> | null | undefined, req: CoachRequest, opts: NormalizeOptions): CoachAdvice {
  let removed = 0;
  const check = (text: unknown, allowed: EvidenceIndex): string => {
    const t = clean(text);
    if (!t) return "";
    if (!checkStatement(t, allowed).ok) {
      removed++;
      return "";
    }
    return t;
  };

  const questionById = new Map(req.questions.map((x) => [x.id, x]));
  const findingByKey = new Map(req.findings.map((f) => [f.key, f]));
  const globalAllowed = globalEvidence(req);

  // ── A. Recommended findings
  const recommended: RecommendedFinding[] = [];
  const seenQ = new Set<string>();
  for (const r of raw?.recommendedFindings ?? []) {
    const qs = questionById.get(clean(r?.questionId));
    if (!qs || seenQ.has(qs.id)) continue;
    seenQ.add(qs.id);
    const allowed = questionEvidence(qs, req);
    recommended.push({
      questionId: qs.id,
      header: qs.header,
      reason: check(r.reason, allowed),
      // If the AI's key number does not match the evidence, show the engine's own fact instead.
      keyEvidence: check(r.keyEvidence, allowed) || qs.highlights[0] || qs.facts[1] || qs.facts[0] || "",
    });
  }

  // ── B. What we can say
  const fallbackByKey = new Map((opts.fallback?.whatWeCanSay ?? []).map((w) => [w.findingKey, w.statements]));
  const rawByKey = new Map<string, { kind: string; text: string }[]>();
  for (const w of raw?.whatWeCanSay ?? []) {
    const key = clean(w?.findingKey);
    if (findingByKey.has(key)) rawByKey.set(key, [...(rawByKey.get(key) ?? []), ...(w.statements ?? [])]);
  }
  const talkingPoints: TalkingPoints[] = req.findings.map((f) => {
    const allowed = findingEvidence(f, req);
    const statements: CoachStatement[] = [];
    const seen = new Set<string>();
    const add = (s: { kind: string; text: string }, countRemoval: boolean) => {
      if (statements.length >= MAX_STATEMENTS) return;
      const before = removed;
      const text = check(s?.text, allowed);
      if (!countRemoval) removed = before;
      if (!text || seen.has(text.toLowerCase())) return;
      seen.add(text.toLowerCase());
      statements.push({ kind: classifyStatement(s.kind, text), text });
    };
    for (const s of rawByKey.get(f.key) ?? []) add(s, true);
    if (statements.length < MIN_STATEMENTS) for (const s of fallbackByKey.get(f.key) ?? []) add(s, false);
    return { findingId: f.id, title: f.title, statements };
  });

  // ── C. Suggested comparisons (the engine calculates them when the student asks)
  const selectedIds = new Set(req.findings.map((f) => f.id));
  const comparisons: SuggestedComparison[] = [];
  const seenC = new Set<string>();
  for (const c of raw?.suggestedComparisons ?? []) {
    if (comparisons.length >= MAX_COMPARISONS) break;
    const g = questionById.get(clean(c?.groupQuestionId));
    const t = questionById.get(clean(c?.targetQuestionId));
    if (!g || !t || g.id === t.id || !canGroupBy(g.type)) continue;
    const ref: FindingRef = { kind: "comparison", group: g.header, target: t.header };
    const id = findingId(ref);
    if (selectedIds.has(id) || seenC.has(id)) continue;
    seenC.add(id);
    const reason = check(c.reason, mergeIndexes(questionEvidence(g, req), indexQuestion(t)));
    comparisons.push({ group: g.header, target: t.header, reason });
  }

  // ── D. Story
  const resolveItem = (itemId: string): { ref: FindingRef; title: string } | null => {
    const f = findingByKey.get(itemId);
    if (f) return { ref: f.ref, title: f.title };
    const qs = questionById.get(itemId);
    if (qs) return { ref: { kind: "individual", question: qs.header }, title: qs.header };
    return null;
  };
  const buildSteps = (rawSteps: RawCoachResponse["story"]["steps"] | undefined): StoryStep[] => {
    const steps: StoryStep[] = [];
    const seen = new Set<string>();
    for (const s of rawSteps ?? []) {
      const item = resolveItem(clean(s?.itemId));
      if (!item) continue;
      const id = findingId(item.ref);
      if (seen.has(id)) continue;
      seen.add(id);
      steps.push({ ref: item.ref, findingId: id, title: item.title, role: check(s.role, globalAllowed), note: check(s.note, globalAllowed) });
    }
    return steps;
  };
  let steps = buildSteps(raw?.story?.steps);
  let summary = check(raw?.story?.summary, globalAllowed);
  if (steps.length === 0 && opts.fallback) {
    const before = removed;
    steps = buildSteps(opts.fallback.story.steps);
    if (!summary) summary = check(opts.fallback.story.summary, globalAllowed);
    removed = before;
  }

  return {
    source: opts.source,
    generatedAt: (opts.now ?? new Date()).toISOString(),
    fingerprint: req.fingerprint,
    overview: check(raw?.overview, globalAllowed),
    recommended,
    talkingPoints,
    comparisons,
    story: { summary, steps },
    removedStatements: removed,
  };
}

// ── Applying the story ────────────────────────────────────────────────────────

/**
 * The finding order after accepting the story: the story's steps first, then
 * any selected findings the story did not mention (nothing is silently removed).
 */
export function storyOrder(steps: StoryStep[], current: FindingRef[]): FindingRef[] {
  const out: FindingRef[] = [];
  const seen = new Set<string>();
  for (const r of [...steps.map((s) => s.ref), ...current]) {
    const id = findingId(r);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(r);
  }
  return out;
}

/** True when the student's current order already matches the story. */
export function followsStory(steps: StoryStep[], currentIds: string[]): boolean {
  const order = storyOrder(steps, []).map(findingId);
  return order.length > 0 && order.every((id, i) => currentIds[i] === id);
}
