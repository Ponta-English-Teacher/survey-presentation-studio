import { analyzeSurveyCsv } from "../../lib/engine";
import type { FindingRef } from "../../lib/explorer/findings";
import { buildFinding } from "../../lib/explorer/findings";
import { normalizeAdvice } from "../../lib/presentation-coach/advice";
import { buildCoachRequest } from "../../lib/presentation-coach/evidence";
import { mockCoachResponse } from "../../lib/presentation-coach/mock";
import type { CoachAdvice } from "../../lib/presentation-coach/types";
import { DEFAULT_RESEARCH_CONTEXT, type ResearchContext } from "../../lib/research-context";
import * as exercise from "../fixtures/exerciseSurvey";
import * as classSurvey from "../fixtures/classSurvey";

export const EXERCISE_CONTEXT: ResearchContext = {
  ...DEFAULT_RESEARCH_CONTEXT,
  topic: "Exercise habits of university students",
  researchQuestion: "How often do students in our class exercise, and why?",
  hypothesis: "Male students exercise more than female students.",
};

export function exerciseSetup(refs: FindingRef[], ctx: ResearchContext = EXERCISE_CONTEXT) {
  const { dataset, profile } = analyzeSurveyCsv(exercise.toCsv());
  const selected = refs.map((r) => buildFinding(dataset, r));
  const request = buildCoachRequest(profile, selected, ctx);
  return { dataset, profile, selected, request };
}

export function classSetup(refs: FindingRef[], ctx: ResearchContext = DEFAULT_RESEARCH_CONTEXT) {
  const { dataset, profile } = analyzeSurveyCsv(classSurvey.toCsv());
  const selected = refs.map((r) => buildFinding(dataset, r));
  const request = buildCoachRequest(profile, selected, ctx);
  return { dataset, profile, selected, request };
}

export function mockAdvice(request: ReturnType<typeof exerciseSetup>["request"]): CoachAdvice {
  return normalizeAdvice(mockCoachResponse(request), request, { source: "mock", now: new Date("2026-12-03T00:00:00Z") });
}

/** Every piece of text the student sees in an advice object. */
export function allTexts(a: CoachAdvice): string[] {
  return [
    a.overview,
    ...a.recommended.flatMap((r) => [r.reason, r.keyEvidence]),
    ...a.talkingPoints.flatMap((t) => t.statements.map((s) => s.text)),
    ...a.comparisons.map((c) => c.reason),
    a.story.summary,
    ...a.story.steps.flatMap((s) => [s.role, s.note]),
  ].filter(Boolean);
}
