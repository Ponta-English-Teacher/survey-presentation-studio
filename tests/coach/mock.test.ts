import { describe, expect, it } from "vitest";
import { canGroupBy, findingId } from "../../lib/explorer/findings";
import { isDiscouraged } from "../../lib/presentation-coach/guard";
import { mockCoachResponse } from "../../lib/presentation-coach/mock";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";
import { E } from "../fixtures/exerciseSurvey";
import { H } from "../fixtures/classSurvey";
import { allTexts, classSetup, exerciseSetup, mockAdvice } from "./helpers";

const ALL_EXERCISE = [
  { kind: "individual" as const, question: E.exercise },
  { kind: "individual" as const, question: E.health },
  { kind: "individual" as const, question: E.hours },
  { kind: "individual" as const, question: E.sport },
  { kind: "individual" as const, question: E.why },
  { kind: "comparison" as const, group: E.gender, target: E.exercise },
];

describe("the brief's example: 70% of male vs 50% of female respondents exercise", () => {
  const { request } = exerciseSetup([{ kind: "comparison", group: E.gender, target: E.exercise }]);
  const advice = mockAdvice(request);
  const texts = advice.talkingPoints[0].statements.map((s) => s.text);

  it("states the exact proportions about OUR respondents", () => {
    expect(texts).toContain('According to our survey results, 70% of male respondents answered "Yes", compared with 50% of female respondents.');
    expect(texts).toContain('Answering "Yes" was more common among male respondents than among female respondents in our survey.');
  });

  it("never dismisses the finding with caveats", () => {
    for (const t of texts) {
      expect(t).not.toMatch(/significan|sample size|cannot draw|limitation|generali[sz]/i);
    }
  });

  it("links the result to the hypothesis without judging it for the student", () => {
    expect(texts).toContain('We can compare this result with our hypothesis: "Male students exercise more than female students."');
  });
});

describe("What We Can Say", () => {
  const { request } = exerciseSetup(ALL_EXERCISE);
  const advice = mockAdvice(request);

  it("gives several statements for every selected finding", () => {
    expect(advice.talkingPoints.map((t) => t.findingId)).toEqual(ALL_EXERCISE.map(findingId));
    for (const t of advice.talkingPoints) expect(t.statements.length).toBeGreaterThanOrEqual(3);
  });

  it("separates what the data shows from possible explanations", () => {
    for (const t of advice.talkingPoints) {
      expect(t.statements.some((s) => s.kind === "observation")).toBe(true);
      expect(t.statements.some((s) => s.kind === "interpretation")).toBe(true);
    }
  });

  it("uses only numbers from the evidence (nothing removed by the checks)", () => {
    expect(advice.removedStatements).toBe(0);
  });

  it("describes scales, numbers, multiple selections and comments", () => {
    const say = (id: string) => advice.talkingPoints.find((t) => t.findingId === id)!.statements.map((s) => s.text);
    expect(say(findingId({ kind: "individual", question: E.health }))).toContain(
      'Among our respondents, 13 of 20 (65%) chose the upper end of the scale ("Agree" and "Strongly agree").'
    );
    expect(say(findingId({ kind: "individual", question: E.hours }))).toContain(
      'According to our survey results, the average answer to "Hours of exercise per week" was 2.6, and the median was 2.'
    );
    expect(say(findingId({ kind: "individual", question: E.sport }))).toContain(
      'Our data shows that the most popular choice for "Which sports do you play? (select all that apply)" was "Running", selected by 6 of 14 respondents (42.9%).'
    );
    expect(say(findingId({ kind: "individual", question: E.why }))).toContain('One respondent wrote: "It is fun"');
  });

  it("uses the encouraged classroom phrases", () => {
    const joined = allTexts(advice).join("\n");
    for (const phrase of ["According to our survey results", "Among our respondents", "Our data shows that", "These results suggest that", "One possible explanation is that"]) {
      expect(joined).toContain(phrase);
    }
  });

  it("says nothing discouraging or causal anywhere", () => {
    for (const t of allTexts(advice)) expect(isDiscouraged(t)).toBe(false);
  });

  it("describes near-even results as varied rather than exaggerating", () => {
    const { request: r } = classSetup([{ kind: "individual", question: H.food }]);
    const texts = mockAdvice(r).talkingPoints[0].statements.map((s) => s.text);
    expect(texts.join(" ")).toMatch(/spread fairly evenly/);
    expect(texts.join(" ")).not.toMatch(/leaned towards/);
  });
});

describe("Recommended Findings", () => {
  it("recommends ordinary descriptive results, with exact key numbers and reasons", () => {
    const { request } = exerciseSetup([]);
    const advice = mockAdvice(request);
    expect(advice.recommended.length).toBeGreaterThanOrEqual(4);
    const ex = advice.recommended.find((r) => r.header === E.exercise)!;
    expect(ex.keyEvidence).toBe('"Yes": 12 of 20 (60.0%)');
    expect(ex.reason).toMatch(/research question/);
  });

  it("works without any research question or selections", () => {
    const { request } = classSetup([], DEFAULT_RESEARCH_CONTEXT);
    const advice = mockAdvice(request);
    expect(advice.recommended.length).toBeGreaterThan(0);
    expect(advice.talkingPoints).toEqual([]);
    expect(advice.story.steps.length).toBeGreaterThan(0);
    expect(advice.removedStatements).toBe(0);
  });
});

describe("Suggested Comparisons", () => {
  it("are optional, possible in the engine, and not already selected", () => {
    const { request } = exerciseSetup(ALL_EXERCISE);
    const advice = mockAdvice(request);
    const selected = new Set(ALL_EXERCISE.map(findingId));
    for (const c of advice.comparisons) {
      const g = request.questions.find((q) => q.header === c.group)!;
      expect(canGroupBy(g.type)).toBe(true);
      expect(c.group).not.toBe(c.target);
      expect(selected.has(findingId({ kind: "comparison", ...c }))).toBe(false);
    }
    expect(advice.comparisons.length).toBeLessThanOrEqual(3);
  });

  it("are not suggested when nothing in the questionnaire calls for them", () => {
    const { request } = classSetup([], DEFAULT_RESEARCH_CONTEXT);
    expect(mockCoachResponse(request).suggestedComparisons).toEqual([]);
  });

  it("never use a background question as the result, or reverse a selected comparison", () => {
    const { request } = classSetup([{ kind: "comparison", group: H.job, target: H.food }], {
      ...DEFAULT_RESEARCH_CONTEXT,
      researchQuestion: "How much do students spend on food, and does having a part-time job matter?",
    });
    const advice = mockAdvice(request);
    expect(advice.comparisons.some((c) => c.group === H.food && c.target === H.job)).toBe(false);
    expect(advice.comparisons.some((c) => c.target === H.gender || c.target === H.job)).toBe(false);
  });
});

describe("Presentation Story", () => {
  it("orders: respondents first, main results, comparisons, then comments — and only findings", () => {
    const { request } = exerciseSetup([...ALL_EXERCISE, { kind: "individual", question: E.gender }]);
    const advice = mockAdvice(request);
    const roles = advice.story.steps.map((s) => s.role);
    expect(roles[0]).toBe("Introduce our respondents");
    expect(roles[roles.length - 1]).toBe("Respondents' own words");
    expect(roles.indexOf("Comparing groups")).toBeGreaterThan(roles.indexOf("Main result"));
    expect(advice.story.steps).toHaveLength(7);
    expect(advice.story.steps.at(-1)!.note).toMatch(/Overall, we found that/);
    expect(allTexts(advice).join(" ")).not.toMatch(/limitation/i);
  });

  it("is deterministic", () => {
    const { request } = exerciseSetup(ALL_EXERCISE);
    expect(mockCoachResponse(request)).toEqual(mockCoachResponse(request));
  });
});

describe("background questions", () => {
  it("describe an even split plainly", () => {
    const { request } = exerciseSetup([{ kind: "individual", question: E.gender }]);
    const advice = mockAdvice(request);
    expect(advice.talkingPoints[0].statements[0].text).toBe('Among our 20 respondents, the numbers were evenly split: 10 each for "Male" and "Female" (50% each).');
    expect(advice.removedStatements).toBe(0);
  });
});
