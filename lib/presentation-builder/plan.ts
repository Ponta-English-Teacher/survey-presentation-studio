/**
 * Builds and edits the presentation plan. Deterministic: no AI call is needed
 * to make a plan. Talking points come from the AI Coach's (checked) advice,
 * re-checked against the current data; anything missing comes from the free
 * practice coach, so every finding slide always has something to say.
 */
import type { SurveyProfile } from "../engine";
import type { FindingRef, SelectedFinding } from "../explorer/findings";
import { findingId } from "../explorer/findings";
import { findingEvidence, normalizeAdvice } from "../presentation-coach/advice";
import { buildCoachRequest } from "../presentation-coach/evidence";
import { checkStatement } from "../presentation-coach/guard";
import { PROFILE_HEADER } from "../presentation-coach/language";
import { mockCoachResponse } from "../presentation-coach/mock";
import type { CoachAdvice, CoachStatement } from "../presentation-coach/types";
import type { ResearchContext } from "../research-context";
import type { PlanSlide, PresentationPlan, SlideKind, TalkingPoint } from "./types";
import { needsComment } from "./types";

/** How many points start out selected: the first few observations and one interpretation. */
const DEFAULT_OBSERVATIONS = 3;
const DEFAULT_INTERPRETATIONS = 1;

export function slideIdFor(kind: SlideKind, ref?: FindingRef): string {
  return ref ? `f:${findingId(ref)}` : kind;
}

export function toTalkingPoints(slideId: string, statements: CoachStatement[]): TalkingPoint[] {
  let obs = 0;
  let interp = 0;
  return statements.map((s, i) => {
    const selected = s.kind === "observation" ? obs++ < DEFAULT_OBSERVATIONS : interp++ < DEFAULT_INTERPRETATIONS;
    return { id: `${slideId}#${i}`, kind: s.kind, text: s.text, original: s.text, selected };
  });
}

// ── Talking points for findings ───────────────────────────────────────────────

export interface PointsContext {
  profile: SurveyProfile;
  researchContext: ResearchContext;
  advice: CoachAdvice | null;
}

/**
 * Talking points for each finding: the AI coach's statements that still match
 * the current numbers, otherwise the practice coach's.
 */
export function talkingPointsFor(
  findings: SelectedFinding[],
  ctx: PointsContext
): Map<string, { statements: CoachStatement[]; source: "coach" | "practice" }> {
  const usable = findings.filter((f) => !f.error && f.evidence);
  const req = buildCoachRequest(ctx.profile, usable, ctx.researchContext);
  const practice = normalizeAdvice(mockCoachResponse(req), req, { source: "mock" });
  const out = new Map<string, { statements: CoachStatement[]; source: "coach" | "practice" }>();
  for (const f of req.findings) {
    const fromCoach = ctx.advice?.talkingPoints.find((t) => t.findingId === f.id)?.statements ?? [];
    const evidence = findingEvidence(f, req);
    const stillTrue = fromCoach.filter((s) => checkStatement(s.text, evidence).ok);
    if (ctx.advice?.source === "ai" && stillTrue.length > 0) {
      out.set(f.id, { statements: stillTrue, source: "coach" });
      continue;
    }
    const practiceStatements = practice.talkingPoints.find((t) => t.findingId === f.id)?.statements ?? [];
    // Mock-mode coach advice is the practice coach too; label it honestly.
    out.set(f.id, { statements: stillTrue.length > 0 ? stillTrue : practiceStatements, source: "practice" });
  }
  return out;
}

// ── Slides ────────────────────────────────────────────────────────────────────

const FINDING_STRUCTURE = (header: string) => [
  `Introduce the question: "${header}"`,
  "Describe the results, using the numbers on the slide.",
  "Highlight one interesting point.",
  "Add your own comment.",
];

const COMPARISON_STRUCTURE = (target: string, group: string) => [
  `Explain what you compared: answers to "${target}", split by "${group}".`,
  "Describe how each group answered.",
  "Point out the biggest difference — or an interesting similarity.",
  "Add your own comment.",
];

export function isProfileFinding(f: SelectedFinding, advice: CoachAdvice | null): boolean {
  if (f.ref.kind !== "individual") return false;
  const role = advice?.story.steps.find((s) => s.findingId === f.id)?.role ?? "";
  return /introduce our respondents/i.test(role) || PROFILE_HEADER.test(f.ref.question);
}

export function findingSlide(
  f: SelectedFinding,
  points: { statements: CoachStatement[]; source: "coach" | "practice" } | undefined,
  kind: "finding" | "participants" = "finding"
): PlanSlide {
  const id = slideIdFor(kind, f.ref);
  const structure =
    kind === "participants"
      ? ["Tell the audience who answered your survey.", "Mention the main groups, with numbers."]
      : f.ref.kind === "individual"
      ? FINDING_STRUCTURE(f.ref.question)
      : COMPARISON_STRUCTURE(f.ref.target, f.ref.group);
  return {
    id,
    kind,
    title: kind === "participants" ? "Who Answered Our Survey" : f.title,
    ref: f.ref,
    content: [],
    structure,
    points: toTalkingPoints(id, points?.statements ?? []),
    comment: "",
    pointsSource: points?.source,
  };
}

function textSlide(kind: SlideKind, title: string, content: string[], structure: string[], points: string[]): PlanSlide {
  return {
    id: kind,
    kind,
    title,
    content,
    structure,
    points: toTalkingPoints(
      kind,
      points.map((text) => ({ kind: "observation" as const, text }))
    ).map((p) => ({ ...p, selected: true })),
    comment: "",
  };
}

export function titleSlide(ctx: ResearchContext, respondents: number): PlanSlide {
  const topic = (ctx.topic ?? "").trim();
  return textSlide(
    "title",
    topic || "Our Survey Results",
    [`A survey of ${respondents} respondents`],
    ["Greet the audience and introduce your group.", "Say what you investigated."],
    [
      topic ? `Today, we would like to talk about our survey on "${topic}".` : "Today, we would like to talk about our survey.",
      `${respondents} people answered our questionnaire.`,
    ]
  );
}

export function questionSlide(ctx: ResearchContext): PlanSlide | null {
  const rq = (ctx.researchQuestion ?? "").trim();
  const h = (ctx.hypothesis ?? "").trim();
  if (!rq && !h) return null;
  const content = [rq, h ? `Our hypothesis: ${h}` : ""].filter(Boolean);
  const points = [rq ? `Our research question was: "${rq}"` : "", h ? `Before the survey, our hypothesis was: "${h}"` : ""].filter(Boolean);
  return textSlide("question", "Our Research Question", content, ["Read your research question clearly.", "Say what you expected, if you had a hypothesis."], points);
}

export function participantsTextSlide(respondents: number): PlanSlide {
  return textSlide(
    "participants",
    "Who Answered Our Survey",
    [`${respondents} respondents`],
    ["Tell the audience who answered your survey."],
    [`${respondents} people answered our survey.`]
  );
}

export function conclusionSlide(slides: PlanSlide[], ctx: ResearchContext): PlanSlide {
  const findings = slides.filter(needsComment);
  const rq = (ctx.researchQuestion ?? "").trim();
  const slide = textSlide(
    "conclusion",
    "Conclusion",
    findings.map((s) => s.title),
    [
      rq ? `Remind the audience of your research question: "${rq}"` : "Remind the audience what you investigated.",
      'Sum up your main findings: "Overall, we found that …"',
      "Finish with your own final thought.",
    ],
    // One key observation from each finding, as a reminder.
    findings.map((s) => s.points.find((p) => p.kind === "observation")?.text ?? "").filter(Boolean)
  );
  return slide;
}

// ── Whole plan ────────────────────────────────────────────────────────────────

export interface PlanInput extends PointsContext {
  /** The student's selected findings, in the AI Coach's (or the student's) order. */
  findings: SelectedFinding[];
  now?: Date;
}

export function buildPlan(input: PlanInput): PresentationPlan {
  const { profile, researchContext, advice } = input;
  const findings = input.findings.filter((f) => !f.error && f.evidence);
  const points = talkingPointsFor(findings, input);

  const slides: PlanSlide[] = [titleSlide(researchContext, profile.respondents)];
  const q = questionSlide(researchContext);
  if (q) slides.push(q);

  const profiles = findings.filter((f) => isProfileFinding(f, advice));
  if (profiles.length > 0) for (const f of profiles) slides.push(findingSlide(f, points.get(f.id), "participants"));
  else slides.push(participantsTextSlide(profile.respondents));

  for (const f of findings) if (!profiles.includes(f)) slides.push(findingSlide(f, points.get(f.id)));
  slides.push(conclusionSlide(slides, researchContext));

  return {
    title: (researchContext.topic ?? "").trim() || "Our Survey Results",
    slides,
    createdAt: (input.now ?? new Date()).toISOString(),
  };
}

/**
 * Rebuilds the plan from the latest coach order while keeping the student's
 * work: titles, chosen/edited points and comments of matching slides are kept,
 * and slides the student added that are not in the new plan stay (before the conclusion).
 */
export function mergePlan(previous: PresentationPlan, fresh: PresentationPlan): PresentationPlan {
  const old = new Map(previous.slides.map((s) => [s.id, s]));
  const keep = (s: PlanSlide): PlanSlide => {
    const o = old.get(s.id);
    return o ? { ...s, title: o.title, content: o.content, points: o.points, comment: o.comment, pointsSource: o.pointsSource ?? s.pointsSource } : s;
  };
  const merged = fresh.slides.map(keep);
  const ids = new Set(merged.map((s) => s.id));
  const extra = previous.slides.filter((s) => !ids.has(s.id));
  const conclusionAt = merged.findIndex((s) => s.kind === "conclusion");
  if (conclusionAt >= 0) merged.splice(conclusionAt, 0, ...extra);
  else merged.push(...extra);
  return { ...fresh, title: previous.title, slides: merged };
}

// ── Editing helpers (pure) ────────────────────────────────────────────────────

export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const j = index + delta;
  if (index < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[index], next[j]] = [next[j], next[index]];
  return next;
}

export function updateSlide(plan: PresentationPlan, id: string, change: (s: PlanSlide) => PlanSlide): PresentationPlan {
  return { ...plan, slides: plan.slides.map((s) => (s.id === id ? change(s) : s)) };
}

export function removeSlide(plan: PresentationPlan, id: string): PresentationPlan {
  return { ...plan, slides: plan.slides.filter((s) => s.id !== id) };
}

export function moveSlide(plan: PresentationPlan, id: string, delta: -1 | 1): PresentationPlan {
  const slides = moveItem(plan.slides, plan.slides.findIndex((s) => s.id === id), delta);
  return slides === plan.slides ? plan : { ...plan, slides };
}

/** Inserts a slide before the conclusion (or at the end); ignores duplicates. */
export function insertSlide(plan: PresentationPlan, slide: PlanSlide): PresentationPlan {
  if (plan.slides.some((s) => s.id === slide.id)) return plan;
  const slides = [...plan.slides];
  const at = slide.kind === "conclusion" ? -1 : slides.findIndex((s) => s.kind === "conclusion");
  if (slide.kind === "title") slides.unshift(slide);
  else if (at >= 0) slides.splice(at, 0, slide);
  else slides.push(slide);
  return { ...plan, slides };
}

export interface CommentProgress {
  done: number;
  total: number;
  /** Ids of finding slides still waiting for a comment. */
  missing: string[];
}

export function commentProgress(plan: PresentationPlan): CommentProgress {
  const slides = plan.slides.filter(needsComment);
  const missing = slides.filter((s) => !s.comment.trim()).map((s) => s.id);
  return { done: slides.length - missing.length, total: slides.length, missing };
}

/** Selected findings that have no slide yet. */
export function findingsNotInPlan(plan: PresentationPlan, findings: SelectedFinding[]): SelectedFinding[] {
  const ids = new Set(plan.slides.map((s) => s.id));
  return findings.filter((f) => !f.error && !ids.has(slideIdFor("finding", f.ref)));
}

