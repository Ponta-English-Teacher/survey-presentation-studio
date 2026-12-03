import { analyzeSurveyCsv } from "../../lib/engine";
import type { FindingRef } from "../../lib/explorer/findings";
import { buildFinding } from "../../lib/explorer/findings";
import { buildPlan } from "../../lib/presentation-builder/plan";
import type { CoachAdvice } from "../../lib/presentation-coach/types";
import { toCsv, E } from "../fixtures/exerciseSurvey";
import { EXERCISE_CONTEXT } from "../coach/helpers";

export const STORY: FindingRef[] = [
  { kind: "individual", question: E.gender },
  { kind: "individual", question: E.exercise },
  { kind: "individual", question: E.health },
  { kind: "comparison", group: E.gender, target: E.exercise },
];

export function planSetup(refs: FindingRef[] = STORY, advice: CoachAdvice | null = null, ctx = EXERCISE_CONTEXT) {
  const { dataset, profile } = analyzeSurveyCsv(toCsv());
  const findings = refs.map((r) => buildFinding(dataset, r));
  const plan = buildPlan({ profile, researchContext: ctx, advice, findings, now: new Date("2026-12-03T00:00:00Z") });
  const evidenceFor = (ref: FindingRef) => buildFinding(dataset, ref);
  return { dataset, profile, findings, plan, evidenceFor };
}
