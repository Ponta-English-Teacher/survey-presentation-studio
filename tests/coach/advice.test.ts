import { describe, expect, it } from "vitest";
import { findingId } from "../../lib/explorer/findings";
import { followsStory, normalizeAdvice, storyOrder } from "../../lib/presentation-coach/advice";
import { mockCoachResponse } from "../../lib/presentation-coach/mock";
import type { RawCoachResponse } from "../../lib/presentation-coach/types";
import { E } from "../fixtures/exerciseSurvey";
import { exerciseSetup } from "./helpers";

const refs = [
  { kind: "individual" as const, question: E.exercise },
  { kind: "comparison" as const, group: E.gender, target: E.exercise },
];
const { request } = exerciseSetup(refs);
const qid = (header: string) => request.questions.find((q) => q.header === header)!.id;

function raw(partial: Partial<RawCoachResponse>): RawCoachResponse {
  return {
    overview: "",
    recommendedFindings: [],
    whatWeCanSay: [],
    suggestedComparisons: [],
    story: { summary: "", steps: [] },
    ...partial,
  };
}

describe("checking AI output", () => {
  it("keeps grounded statements and removes invented numbers and discouraging lines", () => {
    const advice = normalizeAdvice(
      raw({
        whatWeCanSay: [
          {
            findingKey: "F2",
            statements: [
              { kind: "observation", text: "According to our survey results, 70% of male respondents exercise regularly, compared with 50% of female respondents." },
              { kind: "observation", text: "Regular exercise was more common among the male respondents in our survey." },
              { kind: "observation", text: "The difference was 20 percentage points." },
              { kind: "observation", text: "That is 75% of male respondents." },
              { kind: "interpretation", text: "However, because of the small sample size and lack of statistical significance, we cannot draw meaningful conclusions." },
              { kind: "interpretation", text: "One possible explanation is that many male respondents play team sports." },
            ],
          },
        ],
      }),
      request,
      { source: "ai" }
    );
    const texts = advice.talkingPoints.find((t) => t.findingId === findingId(refs[1]))!.statements.map((s) => s.text);
    expect(texts).toEqual([
      "According to our survey results, 70% of male respondents exercise regularly, compared with 50% of female respondents.",
      "Regular exercise was more common among the male respondents in our survey.",
      "The difference was 20 percentage points.",
      "One possible explanation is that many male respondents play team sports.",
    ]);
    expect(advice.removedStatements).toBe(2);
  });

  it("checks numbers against the finding they talk about, not the whole survey", () => {
    // 2.6 is the average hours — true elsewhere in the survey, but not evidence for F1.
    const advice = normalizeAdvice(
      raw({ whatWeCanSay: [{ findingKey: "F1", statements: [{ kind: "observation", text: "On average, respondents exercise 2.6 hours a week." }] }] }),
      request,
      { source: "ai" }
    );
    expect(advice.talkingPoints[0].statements).toEqual([]);
    expect(advice.removedStatements).toBe(1);
  });

  it("fills thin findings from the deterministic coach without counting that as removed", () => {
    const fallback = mockCoachResponse(request);
    const advice = normalizeAdvice(raw({}), request, { source: "ai", fallback });
    for (const t of advice.talkingPoints) expect(t.statements.length).toBeGreaterThanOrEqual(2);
    expect(advice.story.steps.length).toBeGreaterThan(0);
    expect(advice.removedStatements).toBe(0);
  });

  it("drops unknown ids and impossible or duplicate comparisons", () => {
    const advice = normalizeAdvice(
      raw({
        recommendedFindings: [
          { questionId: "q99", reason: "x", keyEvidence: "x" },
          { questionId: qid(E.health), reason: "Shows how healthy our respondents feel.", keyEvidence: "65% agreed" },
          { questionId: qid(E.health), reason: "duplicate", keyEvidence: "" },
        ],
        whatWeCanSay: [{ findingKey: "F9", statements: [{ kind: "observation", text: "Nothing" }] }],
        suggestedComparisons: [
          { groupQuestionId: qid(E.hours), targetQuestionId: qid(E.health), reason: "numeric groups are impossible" },
          { groupQuestionId: qid(E.gender), targetQuestionId: qid(E.gender), reason: "same question" },
          { groupQuestionId: qid(E.gender), targetQuestionId: qid(E.exercise), reason: "already selected" },
          { groupQuestionId: qid(E.gender), targetQuestionId: qid(E.health), reason: "See whether male and female respondents feel equally healthy." },
          { groupQuestionId: qid(E.gender), targetQuestionId: qid(E.health), reason: "duplicate" },
        ],
        story: {
          summary: "Start with exercise, then compare groups.",
          steps: [
            { itemId: "F2", role: "Main result", note: "" },
            { itemId: "LIMITATIONS", role: "Survey limitations", note: "" },
            { itemId: qid(E.health), role: "Supporting result", note: "" },
            { itemId: "F2", role: "again", note: "" },
          ],
        },
      }),
      request,
      { source: "ai" }
    );
    expect(advice.recommended.map((r) => r.header)).toEqual([E.health]);
    expect(advice.recommended[0].keyEvidence).toBe("65% agreed");
    expect(advice.comparisons).toEqual([
      { group: E.gender, target: E.health, reason: "See whether male and female respondents feel equally healthy." },
    ]);
    expect(advice.story.steps.map((s) => s.findingId)).toEqual([findingId(refs[1]), findingId({ kind: "individual", question: E.health })]);
  });

  it("replaces a key number that does not match the data with the engine's own fact", () => {
    const advice = normalizeAdvice(
      raw({ recommendedFindings: [{ questionId: qid(E.health), reason: "Good chart.", keyEvidence: "80% feel healthy" }] }),
      request,
      { source: "ai" }
    );
    expect(advice.recommended[0].keyEvidence).toBe('Upper end of the scale ("Agree" and "Strongly agree") combined: 13 of 20 (65.0%).');
  });

  it("survives malformed input", () => {
    const advice = normalizeAdvice({ whatWeCanSay: [null as never], story: undefined as never }, request, { source: "ai" });
    expect(advice.talkingPoints).toHaveLength(2);
    expect(advice.story.steps).toEqual([]);
  });

  it("records the fingerprint of the evidence it was written for", () => {
    expect(normalizeAdvice(raw({}), request, { source: "mock" }).fingerprint).toBe(request.fingerprint);
  });
});

describe("applying the story", () => {
  const steps = normalizeAdvice(mockCoachResponse(request), request, { source: "mock" }).story.steps;

  it("puts story steps first and keeps findings the story did not mention", () => {
    const extra = { kind: "individual" as const, question: E.why };
    const order = storyOrder(steps.slice(0, 1), [...refs, extra]);
    expect(order.map(findingId)).toEqual([steps[0].findingId, ...[...refs, extra].map(findingId).filter((id) => id !== steps[0].findingId)]);
  });

  it("knows when the student's order already follows the story", () => {
    const ids = storyOrder(steps, refs).map(findingId);
    expect(followsStory(steps, ids)).toBe(true);
    expect(followsStory(steps, [...ids].reverse())).toBe(ids.length < 2);
    expect(followsStory([], ids)).toBe(false);
  });
});
