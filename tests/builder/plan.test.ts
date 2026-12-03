import { describe, expect, it } from "vitest";
import { buildFinding, findingId } from "../../lib/explorer/findings";
import {
  buildPlan,
  commentProgress,
  findingSlide,
  findingsNotInPlan,
  insertSlide,
  mergePlan,
  moveSlide,
  removeSlide,
  talkingPointsFor,
  updateSlide,
} from "../../lib/presentation-builder/plan";
import { normalizeAdvice } from "../../lib/presentation-coach/advice";
import { buildCoachRequest } from "../../lib/presentation-coach/evidence";
import { mockCoachResponse } from "../../lib/presentation-coach/mock";
import type { CoachAdvice } from "../../lib/presentation-coach/types";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";
import { E } from "../fixtures/exerciseSurvey";
import { EXERCISE_CONTEXT } from "../coach/helpers";
import { planSetup, STORY } from "./helpers";

describe("building the plan", () => {
  const { plan } = planSetup();

  it("follows a logical structure: title, research question, participants, findings, conclusion", () => {
    expect(plan.slides.map((s) => s.kind)).toEqual(["title", "question", "participants", "finding", "finding", "finding", "conclusion"]);
    expect(plan.slides.map((s) => s.title)).toEqual([
      "Exercise habits of university students",
      "Our Research Question",
      "Who Answered Our Survey",
      E.exercise,
      E.health,
      `${E.exercise} — by ${E.gender}`,
      "Conclusion",
    ]);
  });

  it("never adds a limitations slide", () => {
    expect(plan.slides.some((s) => /limitation/i.test(s.title + s.content.join(" ")))).toBe(false);
  });

  it("uses the profile question as the participants slide, with its chart", () => {
    const p = plan.slides[2];
    expect(p.ref).toEqual({ kind: "individual", question: E.gender });
    expect(p.id).toBe(`f:${findingId({ kind: "individual", question: E.gender })}`);
  });

  it("gives each finding slide a structure and several talking points — not a narration", () => {
    for (const s of plan.slides.filter((x) => x.kind === "finding")) {
      expect(s.structure.at(-1)).toBe("Add your own comment.");
      expect(s.points.length).toBeGreaterThanOrEqual(3);
      expect(s.points.some((p) => p.kind === "observation")).toBe(true);
      expect(s.points.some((p) => p.kind === "interpretation")).toBe(true);
      expect(s.comment).toBe("");
    }
    const cmp = plan.slides.find((s) => s.ref?.kind === "comparison")!;
    expect(cmp.points.map((p) => p.text)).toContain(
      'According to our survey results, 70% of male respondents answered "Yes", compared with 50% of female respondents.'
    );
  });

  it("pre-selects a few observations and one interpretation; the student can change this", () => {
    const s = plan.slides.find((x) => x.kind === "finding")!;
    expect(s.points.filter((p) => p.selected && p.kind === "observation").length).toBeLessThanOrEqual(3);
    expect(s.points.filter((p) => p.selected && p.kind === "interpretation")).toHaveLength(1);
  });

  it("recaps one key observation per finding on the conclusion slide", () => {
    const c = plan.slides.at(-1)!;
    expect(c.content).toEqual([E.exercise, E.health, `${E.exercise} — by ${E.gender}`]);
    expect(c.points).toHaveLength(3);
  });

  it("works with descriptive results only and without a research question", () => {
    const { plan: p } = planSetup([{ kind: "individual", question: E.hours }], null, DEFAULT_RESEARCH_CONTEXT);
    expect(p.slides.map((s) => s.kind)).toEqual(["title", "participants", "finding", "conclusion"]);
    expect(p.slides[0].title).toBe("Our Survey Results");
    expect(p.slides[1].content).toEqual(["20 respondents"]);
  });
});

describe("talking points", () => {
  it("label mock-mode coach advice as practice", () => {
    const { plan } = planSetup();
    expect(plan.slides.filter((s) => s.kind === "finding").every((s) => s.pointsSource === "practice")).toBe(true);
  });

  it("reuse AI coach statements that still match the data, and drop ones that no longer do", () => {
    const { profile, findings } = planSetup();
    const req = buildCoachRequest(profile, findings, EXERCISE_CONTEXT);
    const advice: CoachAdvice = normalizeAdvice(mockCoachResponse(req), req, { source: "ai" });
    const cmpId = findingId(STORY[3]);
    advice.talkingPoints = advice.talkingPoints.map((t) =>
      t.findingId === cmpId
        ? {
            ...t,
            statements: [
              { kind: "observation", text: "Our data shows that 70% of male respondents exercise regularly." },
              { kind: "observation", text: "Our data shows that 90% of male respondents exercise regularly." },
            ],
          }
        : t
    );
    const points = talkingPointsFor(findings, { profile, researchContext: EXERCISE_CONTEXT, advice });
    expect(points.get(cmpId)).toEqual({
      source: "coach",
      statements: [{ kind: "observation", text: "Our data shows that 70% of male respondents exercise regularly." }],
    });
  });
});

describe("editing the plan", () => {
  const { plan, dataset } = planSetup();
  const findingIds = plan.slides.filter((s) => s.kind === "finding").map((s) => s.id);

  it("tracks which findings slides have an original comment (without blocking unfinished work)", () => {
    expect(commentProgress(plan)).toEqual({ done: 0, total: 3, missing: findingIds });
    const one = updateSlide(plan, findingIds[0], (s) => ({ ...s, comment: "I was surprised that so many people exercise." }));
    expect(commentProgress(one)).toEqual({ done: 1, total: 3, missing: findingIds.slice(1) });
    const blank = updateSlide(plan, findingIds[1], (s) => ({ ...s, comment: "   " }));
    expect(commentProgress(blank).done).toBe(0);
  });

  it("adds, removes and reorders slides", () => {
    const extra = findingSlide(buildFinding(dataset, { kind: "individual", question: E.hours }), undefined);
    const added = insertSlide(plan, extra);
    expect(added.slides.at(-2)!.id).toBe(extra.id);
    expect(insertSlide(added, extra)).toBe(added);
    expect(removeSlide(added, extra.id).slides).toHaveLength(plan.slides.length);
    const moved = moveSlide(plan, findingIds[1], -1);
    expect(moved.slides.map((s) => s.id).indexOf(findingIds[1])).toBe(plan.slides.map((s) => s.id).indexOf(findingIds[0]));
    expect(moveSlide(plan, "title", -1)).toBe(plan);
  });

  it("rebuilding keeps the student's comments, edits and extra slides", () => {
    let edited = updateSlide(plan, findingIds[0], (s) => ({
      ...s,
      title: "Most of us exercise",
      comment: "I expected fewer people to exercise.",
      points: s.points.map((p, i) => (i === 0 ? { ...p, text: "Edited point", selected: false } : p)),
    }));
    edited = insertSlide(edited, findingSlide(buildFinding(dataset, { kind: "individual", question: E.hours }), undefined));
    const fresh = planSetup([...STORY].reverse()).plan;
    const merged = mergePlan(edited, fresh);
    const kept = merged.slides.find((s) => s.id === findingIds[0])!;
    expect(kept.title).toBe("Most of us exercise");
    expect(kept.comment).toBe("I expected fewer people to exercise.");
    expect(kept.points[0]).toMatchObject({ text: "Edited point", selected: false });
    expect(merged.slides.some((s) => s.ref?.kind === "individual" && s.ref.question === E.hours)).toBe(true);
    expect(merged.slides.at(-1)!.kind).toBe("conclusion");
  });

  it("lists selected findings that have no slide yet", () => {
    const { findings } = planSetup();
    const less = removeSlide(plan, findingIds[1]);
    expect(findingsNotInPlan(less, findings).map((f) => f.id)).toEqual([findingIds[1].slice(2)]);
    expect(findingsNotInPlan(plan, findings)).toEqual([]);
  });

  it("skips findings that can no longer be calculated", () => {
    const { profile, dataset: d } = planSetup();
    const broken = buildFinding(d, { kind: "comparison", group: E.hours, target: E.exercise });
    const p = buildPlan({ profile, researchContext: EXERCISE_CONTEXT, advice: null, findings: [broken] });
    expect(p.slides.some((s) => s.kind === "finding")).toBe(false);
  });
});
