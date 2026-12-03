import { describe, expect, it } from "vitest";
import { comparisonHighlights, MAX_RESPONSES, scaleHalves } from "../../lib/presentation-coach/evidence";
import { E } from "../fixtures/exerciseSurvey";
import { H } from "../fixtures/classSurvey";
import { classSetup, EXERCISE_CONTEXT, exerciseSetup } from "./helpers";

describe("coach request", () => {
  it("includes the research context and every substantive question (not metadata)", () => {
    const { request } = exerciseSetup([]);
    expect(request.context).toEqual({
      topic: "Exercise habits of university students",
      researchQuestion: "How often do students in our class exercise, and why?",
      hypothesis: "Male students exercise more than female students.",
    });
    expect(request.respondents).toBe(20);
    expect(request.questions.map((q) => q.header)).toEqual([E.gender, E.exercise, E.sport, E.hours, E.health, E.why]);
    expect(request.questions.find((q) => q.header === E.gender)?.groupable).toBe(true);
    expect(request.questions.find((q) => q.header === E.hours)?.groupable).toBe(false);
  });

  it("keys selected findings F1, F2, … in the student's order, with engine facts", () => {
    const { request } = exerciseSetup([
      { kind: "comparison", group: E.gender, target: E.exercise },
      { kind: "individual", question: E.health },
    ]);
    expect(request.findings.map((f) => f.key)).toEqual(["F1", "F2"]);
    expect(request.findings[0].comparison?.groups.map((g) => [g.label, g.size])).toEqual([
      ["Male", 10],
      ["Female", 10],
    ]);
    expect(request.findings[0].facts).toContain("Male (10 of 10 answered): Yes 7 (70.0%), No 3 (30.0%).");
  });

  it("computes group differences deterministically (the AI never calculates)", () => {
    const { request } = exerciseSetup([{ kind: "comparison", group: E.gender, target: E.exercise }]);
    expect(request.findings[0].highlights).toContain(
      '"Yes": "Male" 70.0% (7 of 10) vs "Female" 50.0% (5 of 10) — highest in "Male", lowest in "Female"; difference 20.0 percentage points.'
    );
  });

  it("combines the two ends of a scale", () => {
    const { request } = classSetup([{ kind: "individual", question: H.agree }]);
    expect(request.findings[0].highlights).toContain('Upper end of the scale ("Agree" and "Strongly agree") combined: 11 of 15 (73.3%).');
    expect(request.findings[0].highlights).toContain('Nobody chose "Strongly disagree".');
  });

  it("names money brackets as ranges, not as an agreement scale", () => {
    const { request } = classSetup([{ kind: "individual", question: H.food }]);
    expect(request.findings[0].question?.scaleKind).toBe("ranges");
    expect(request.findings[0].highlights[0]).toMatch(/^Higher ranges/);
  });

  it("leaves out caveat lines but keeps every group size", () => {
    const { request } = classSetup([{ kind: "comparison", group: H.gender, target: H.job }]);
    const facts = request.findings[0].facts.join("\n");
    expect(facts).not.toMatch(/Small group|causes/);
    expect(facts).toMatch(/Female \(n = 8\), Male \(n = 6\)/);
  });

  it("splits a scale into lower and upper halves around the middle", () => {
    expect(scaleHalves([1, 2, 3, 4, 5])).toEqual({ lower: [1, 2], middle: 3, upper: [4, 5] });
    expect(scaleHalves([1, 2, 3, 4])).toEqual({ lower: [1, 2], middle: null, upper: [3, 4] });
  });

  it("compares averages for numeric questions", () => {
    const { request } = exerciseSetup([{ kind: "comparison", group: E.gender, target: E.hours }]);
    expect(comparisonHighlights(request.findings[0].comparison!)).toEqual([
      'Average: "Male" 3.4, "Female" 1.8. Highest "Male", lowest "Female"; difference 1.6.',
    ]);
  });

  it("caps written answers sent to the AI", () => {
    const { request } = exerciseSetup([{ kind: "individual", question: E.why }]);
    expect(request.findings[0].question?.responses?.length).toBeLessThanOrEqual(MAX_RESPONSES);
    expect(request.findings[0].question?.responses).toContain("It is fun");
  });

  it("skips findings that can no longer be calculated", () => {
    const { request } = exerciseSetup([{ kind: "comparison", group: E.hours, target: E.exercise }]);
    expect(request.findings).toEqual([]);
  });

  it("fingerprint ignores the order of findings (talking points do not depend on it)", () => {
    const a = exerciseSetup([{ kind: "individual", question: E.exercise }, { kind: "individual", question: E.health }]).request.fingerprint;
    const b = exerciseSetup([{ kind: "individual", question: E.health }, { kind: "individual", question: E.exercise }]).request.fingerprint;
    expect(b).toBe(a);
  });

  it("fingerprint changes when selections or context change, and only then", () => {
    const a = exerciseSetup([{ kind: "individual", question: E.exercise }]).request.fingerprint;
    expect(exerciseSetup([{ kind: "individual", question: E.exercise }]).request.fingerprint).toBe(a);
    expect(exerciseSetup([{ kind: "individual", question: E.health }]).request.fingerprint).not.toBe(a);
    expect(exerciseSetup([{ kind: "individual", question: E.exercise }], { ...EXERCISE_CONTEXT, hypothesis: "" }).request.fingerprint).not.toBe(a);
  });
});
