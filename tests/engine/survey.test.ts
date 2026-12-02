import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv, compareGroups, describeQuestion } from "../../lib/engine";
import type { CategoricalStats, MultipleStats, NumericStats } from "../../lib/engine";
import { H, toCsv } from "../fixtures/classSurvey";

describe("end to end: CSV text → profile", () => {
  const { dataset, profile } = analyzeSurveyCsv(toCsv());
  const byHeader = (h: string) => profile.questions.find((q) => q.question.header === h)!;

  it("keeps every column and every respondent", () => {
    expect(profile.respondents).toBe(15);
    expect(profile.questions).toHaveLength(Object.keys(H).length);
  });

  it("detects the expected types", () => {
    const types = Object.fromEntries(profile.questions.map((q) => [q.question.header, q.question.type]));
    expect(types[H.ts]).toBe("metadata");
    expect(types[H.gender]).toBe("single_choice");
    expect(types[H.job]).toBe("single_choice");
    expect(types[H.food]).toBe("ordinal");
    expect(types[H.agree]).toBe("ordinal");
    expect(types[H.rate]).toBe("ordinal");
    expect(types[H.clubs]).toBe("multiple_choice");
    expect(types[H.age]).toBe("numeric");
    expect(types[H.comment]).toBe("open_ended");
  });

  it("does not exclude a question with many distinct answers (hometown: 15 different answers)", () => {
    const hometown = byHeader(H.hometown);
    expect(hometown.basis.valid).toBe(15);
    expect(hometown.question.detection.needsReview).toBe(true);
    // Whatever type it was given, the student gets a table of the answers.
    const s = hometown.stats;
    expect(["categorical", "open_ended"]).toContain(s.kind);
  });

  it("counts gender with missing values and clear denominators", () => {
    const g = byHeader(H.gender);
    expect(g.basis).toEqual({ respondents: 15, valid: 14, missing: 1, invalid: 0 });
    const s = g.stats as CategoricalStats;
    expect(s.options.map((o) => [o.label, o.count])).toEqual([
      ["Female", 8],
      ["Male", 6],
    ]);
    expect(s.options[0].percent).toBeCloseTo((8 / 14) * 100, 5);
    expect(s.options[0].percentOfRespondents).toBeCloseTo((8 / 15) * 100, 5);
  });

  it("lists food spending in money order", () => {
    const s = byHeader(H.food).stats as CategoricalStats;
    expect(s.options.map((o) => o.label)).toEqual([
      "Less than ¥5,000",
      "¥5,000–¥10,000",
      "¥10,000–¥20,000",
      "More than ¥20,000",
    ]);
    expect(s.options.map((o) => o.count)).toEqual([2, 5, 6, 2]);
  });

  it("counts clubs per option, with the blank answer as missing", () => {
    const c = byHeader(H.clubs);
    const s = c.stats as MultipleStats;
    expect(c.basis).toEqual({ respondents: 15, valid: 14, missing: 1, invalid: 0 });
    expect(Object.fromEntries(s.options.map((o) => [o.label, o.count]))).toEqual({
      Tennis: 7,
      Music: 7,
      Soccer: 5,
    });
    expect(s.totalSelections).toBe(19);
  });

  it("summarizes age", () => {
    const s = byHeader(H.age).stats as NumericStats;
    expect(s.summary!.n).toBe(15);
    expect(s.summary!.min).toBe(19);
    expect(s.summary!.max).toBe(22);
    expect(s.summary!.mean).toBeCloseTo(303 / 15, 5);
  });

  it("keeps the comment responses for quoting", () => {
    const c = byHeader(H.comment);
    expect(c.basis.valid).toBe(6);
    expect(c.basis.missing).toBe(9);
  });

  it("accepts manual corrections end to end", () => {
    const fixed = analyzeSurveyCsv(toCsv(), { [H.hometown]: { type: "open_ended" } });
    expect(fixed.profile.questions.find((q) => q.question.header === H.hometown)!.question.type).toBe("open_ended");
  });
});

describe("compareGroups (gender comparisons and any other pivot)", () => {
  const { dataset } = analyzeSurveyCsv(toCsv());

  it("compares a single-choice question across groups with per-group denominators", () => {
    const cmp = compareGroups(dataset, H.gender, H.job);
    expect(cmp.respondents).toBe(15);
    expect(cmp.groupMissing).toBe(1);
    expect(cmp.groups.map((g) => [g.label, g.size])).toEqual([
      ["Female", 8],
      ["Male", 6],
    ]);
    const female = cmp.groups[0].analysis.stats as CategoricalStats;
    expect(cmp.groups[0].analysis.basis.respondents).toBe(8);
    expect(Object.fromEntries(female.options.map((o) => [o.label, o.count]))).toEqual({ Yes: 4, No: 4 });
    expect(female.options[0].percent).toBeCloseTo(50, 5);
  });

  it("returns the table even when groups are nearly identical (no 'interesting' filter)", () => {
    const cmp = compareGroups(dataset, H.gender, H.job);
    expect(cmp.groups).toHaveLength(2);
  });

  it("gives every group the same ordinal options in scale order, with zeros", () => {
    const cmp = compareGroups(dataset, H.gender, H.agree);
    const labels = cmp.groups.map((g) => (g.analysis.stats as CategoricalStats).options.map((o) => o.label));
    expect(labels[0]).toEqual(labels[1]);
    expect(labels[0]).toEqual(["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]);
    const male = cmp.groups[1].analysis.stats as CategoricalStats;
    expect(male.options[0].count).toBe(0); // no male chose "Strongly disagree" — still listed
  });

  it("compares multiple-selection answers by group using respondents as the base", () => {
    const cmp = compareGroups(dataset, H.gender, H.clubs);
    const female = cmp.groups[0];
    const s = female.analysis.stats as MultipleStats;
    expect(Object.fromEntries(s.options.map((o) => [o.label, o.count]))).toEqual({ Tennis: 5, Music: 6, Soccer: 0 });
    expect(female.analysis.basis.valid).toBe(8);
    const music = s.options.find((o) => o.label === "Music")!;
    expect(music.percent).toBeCloseTo((6 / 8) * 100, 5);
  });

  it("compares numeric answers by group", () => {
    const cmp = compareGroups(dataset, H.gender, H.age);
    const [female, male] = cmp.groups.map((g) => (g.analysis.stats as NumericStats).summary!);
    expect(female.n).toBe(8);
    expect(male.n).toBe(6);
    expect(female.mean).toBeCloseTo(156 / 8, 5);
  });

  it("can group by an ordinal question, in scale order", () => {
    const cmp = compareGroups(dataset, H.food, H.gender);
    expect(cmp.groups.map((g) => g.label)).toEqual([
      "Less than ¥5,000",
      "¥5,000–¥10,000",
      "¥10,000–¥20,000",
      "More than ¥20,000",
    ]);
  });

  it("refuses to group by a question that is not categorical", () => {
    expect(() => compareGroups(dataset, H.age, H.gender)).toThrow(/grouping needs/);
    expect(() => compareGroups(dataset, H.clubs, H.gender)).toThrow(/grouping needs/);
  });

  it("agrees with the overall description when summed across groups plus missing", () => {
    const overall = describeQuestion(dataset, H.job).stats as CategoricalStats;
    const cmp = compareGroups(dataset, H.gender, H.job);
    for (const opt of overall.options) {
      const sum = cmp.groups.reduce(
        (s, g) => s + (g.analysis.stats as CategoricalStats).options.find((o) => o.label === opt.label)!.count,
        0
      );
      // one respondent has no gender, so group sums can be at most the overall count
      expect(sum).toBeLessThanOrEqual(opt.count);
      expect(opt.count - sum).toBeLessThanOrEqual(cmp.groupMissing);
    }
  });
});
