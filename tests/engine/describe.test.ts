import { describe, expect, it } from "vitest";
import { buildDataset, describeQuestion, describeSurvey, summarizeNumbers } from "../../lib/engine";
import type { CategoricalStats, MultipleStats, NumericStats, OpenEndedStats, OverrideMap } from "../../lib/engine";

/**
 * Builds a dataset from a list of cell values. A respondent-number column keeps
 * rows with a blank answer from being treated as blank rows.
 */
function oneColumn(header: string, cells: string[], overrides: OverrideMap = {}) {
  return buildDataset(["No.", header], cells.map((c, i) => ({ "No.": String(i + 1), [header]: c })), overrides);
}

describe("summarizeNumbers", () => {
  it("computes the standard statistics", () => {
    const s = summarizeNumbers([2, 4, 4, 4, 5, 5, 7, 9])!;
    expect(s.n).toBe(8);
    expect(s.sum).toBe(40);
    expect(s.mean).toBe(5);
    expect(s.median).toBe(4.5);
    expect(s.min).toBe(2);
    expect(s.max).toBe(9);
    expect(s.sd).toBeCloseTo(2.138, 3); // sample SD
    expect(s.q1).toBeCloseTo(4, 5);
    expect(s.q3).toBeCloseTo(5.5, 5);
  });
  it("handles one value and no values", () => {
    expect(summarizeNumbers([3])!.sd).toBeNull();
    expect(summarizeNumbers([])).toBeNull();
  });
});

describe("single choice: counts, denominators and merging", () => {
  const ds = oneColumn("Gender", ["Female", "Male", "female", "Female", "", "Male", "N/A", "Other"]);
  const a = describeQuestion(ds, "Gender");
  const stats = a.stats as CategoricalStats;

  it("reports respondents, valid, missing", () => {
    expect(a.basis).toEqual({ respondents: 8, valid: 6, missing: 2, invalid: 0 });
  });
  it("merges spelling variants and sorts most frequent first", () => {
    expect(stats.options.map((o) => [o.label, o.count])).toEqual([
      ["Female", 3],
      ["Male", 2],
      ["Other", 1],
    ]);
    expect(stats.modes).toEqual(["Female"]);
  });
  it("states both denominators", () => {
    const female = stats.options[0];
    expect(female.percent).toBeCloseTo(50, 5); // 3 of 6 valid
    expect(female.percentOfRespondents).toBeCloseTo(37.5, 5); // 3 of 8 respondents
  });
  it("reports ties as several modes", () => {
    const t = describeQuestion(oneColumn("Q", ["a", "b", "a", "b", "c"]), "Q").stats as CategoricalStats;
    expect(t.modes).toEqual(["a", "b"]);
  });
  it("describes a question where nobody answered without dividing by zero", () => {
    const e = describeQuestion(oneColumn("Q", ["", ""], { Q: { type: "single_choice" } }), "Q");
    expect(e.basis).toEqual({ respondents: 2, valid: 0, missing: 2, invalid: 0 });
    expect((e.stats as CategoricalStats).options).toEqual([]);
  });
});

describe("multiple selection: individual options, not combinations", () => {
  const cells = [
    "Pizza, Sushi",
    "Sushi",
    "Pizza, Ramen, Sushi",
    "Ramen",
    "Pizza",
    "Sushi, Ramen",
    "",
  ];
  const ds = oneColumn("Foods (select all that apply)", cells);
  const a = describeQuestion(ds, "Foods (select all that apply)");
  const stats = a.stats as MultipleStats;

  it("is detected as multiple_choice", () => {
    expect(a.question.type).toBe("multiple_choice");
  });
  it("counts respondents per option", () => {
    const byLabel = Object.fromEntries(stats.options.map((o) => [o.label, o.count]));
    expect(byLabel).toEqual({ Sushi: 4, Pizza: 3, Ramen: 3 });
    expect(stats.options.length).toBe(3); // not 6 combinations
  });
  it("uses valid respondents as the percentage base, so percentages exceed 100% in total", () => {
    expect(a.basis).toEqual({ respondents: 7, valid: 6, missing: 1, invalid: 0 });
    const sushi = stats.options[0];
    expect(sushi.percent).toBeCloseTo((4 / 6) * 100, 5);
    expect(sushi.percentOfRespondents).toBeCloseTo((4 / 7) * 100, 5);
    expect(stats.options.reduce((s, o) => s + o.percent, 0)).toBeGreaterThan(100);
  });
  it("reports total selections and the mean per respondent", () => {
    expect(stats.totalSelections).toBe(10);
    expect(stats.meanSelectionsPerRespondent).toBeCloseTo(10 / 6, 5);
  });
  it("counts an option once per respondent even if typed twice", () => {
    const d = oneColumn("Q", ["A, A, B", "B", "A"], { Q: { type: "multiple_choice" } });
    const s = describeQuestion(d, "Q").stats as MultipleStats;
    expect(Object.fromEntries(s.options.map((o) => [o.label, o.count]))).toEqual({ A: 2, B: 2 });
  });
  it("keeps declared options that contain a comma, and lists unchosen declared options with 0", () => {
    const d = oneColumn(
      "Q",
      ["Fast food, snacks, Fruit", "Fruit", "Fast food, snacks"],
      { Q: { type: "multiple_choice", delimiter: ",", options: ["Fast food, snacks", "Fruit", "Rice"] } }
    );
    const s = describeQuestion(d, "Q").stats as MultipleStats;
    expect(Object.fromEntries(s.options.map((o) => [o.label, o.count]))).toEqual({
      "Fast food, snacks": 2,
      Fruit: 2,
      Rice: 0,
    });
  });
  it("does not split a thousands comma inside a selected option", () => {
    const d = oneColumn("Q", ["Rent (¥50,000), Food", "Food"], { Q: { type: "multiple_choice" } });
    const s = describeQuestion(d, "Q").stats as MultipleStats;
    expect(s.options.map((o) => o.label).sort()).toEqual(["Food", "Rent (¥50,000)"]);
  });
});

describe("ordinal: scale order, not alphabetical", () => {
  const cells = ["Agree", "Strongly agree", "Agree", "Neutral", "Disagree", "Agree", ""];
  const ds = oneColumn("English is useful", cells);
  const a = describeQuestion(ds, "English is useful");
  const stats = a.stats as CategoricalStats;

  it("lists every scale level in order, including unchosen levels", () => {
    expect(stats.ordered).toBe(true);
    expect(stats.options.map((o) => o.label)).toEqual([
      "Strongly disagree",
      "Disagree",
      "Neutral",
      "Agree",
      "Strongly agree",
    ]);
    expect(stats.options.map((o) => o.count)).toEqual([0, 1, 1, 3, 1]);
  });
  it("reports mode and median by scale position", () => {
    expect(stats.modes).toEqual(["Agree"]);
    // sorted positions: Disagree, Neutral, Agree, Agree, Agree, Strongly agree → middle two are Agree, Agree
    expect(stats.median).toEqual({ lower: "Agree", upper: "Agree" });
  });
  it("reports a median that falls between two levels", () => {
    const d = oneColumn("Q", ["Never", "Never", "Always", "Always"], { Q: { ordinalOrder: ["Never", "Rarely", "Sometimes", "Often", "Always"] } });
    const s = describeQuestion(d, "Q").stats as CategoricalStats;
    expect(s.median).toEqual({ lower: "Never", upper: "Always" });
  });
  it("uses scale-position percentages with the valid denominator", () => {
    expect(stats.options[3].percent).toBeCloseTo((3 / 6) * 100, 5);
    expect(a.basis.missing).toBe(1);
  });
  it("orders money brackets numerically", () => {
    const d = oneColumn("Monthly spending on food", [
      "More than ¥20,000",
      "¥10,000–¥20,000",
      "Less than ¥5,000",
      "¥5,000–¥10,000",
      "¥5,000–¥10,000",
    ]);
    const s = describeQuestion(d, "Monthly spending on food").stats as CategoricalStats;
    expect(s.options.map((o) => o.label)).toEqual([
      "Less than ¥5,000",
      "¥5,000–¥10,000",
      "¥10,000–¥20,000",
      "More than ¥20,000",
    ]);
    expect(s.orderSource).toBe("numeric_ranges");
  });
  it("gives mean/SD for numeric-coded ratings and keeps all 5 levels", () => {
    const d = oneColumn("How satisfied are you? (1-5)", ["5", "4", "4", "3", "5", "4"]);
    const r = describeQuestion(d, "How satisfied are you? (1-5)");
    const s = r.stats as CategoricalStats;
    expect(s.options.map((o) => [o.label, o.count])).toEqual([
      ["1", 0],
      ["2", 0],
      ["3", 1],
      ["4", 3],
      ["5", 2],
    ]);
    expect(s.codedSummary!.mean).toBeCloseTo(25 / 6, 5);
    expect(s.median).toEqual({ lower: "4", upper: "4" });
  });
  it("does not claim a median when the order is unknown", () => {
    const d = oneColumn("Grade", ["2nd year", "1st year", "1st year"], { Grade: { type: "ordinal" } });
    const s = describeQuestion(d, "Grade").stats as CategoricalStats;
    expect(s.orderSource).toBe("unknown");
    expect(s.median).toBeUndefined();
  });
  it("honours a manual order and appends answers outside it", () => {
    const d = oneColumn("Grade", ["2nd year", "1st year", "Graduate student", "2nd year"], {
      Grade: { ordinalOrder: ["1st year", "2nd year", "3rd year", "4th year"] },
    });
    const s = describeQuestion(d, "Grade").stats as CategoricalStats;
    expect(s.options.map((o) => [o.label, o.count])).toEqual([
      ["1st year", 1],
      ["2nd year", 2],
      ["3rd year", 0],
      ["4th year", 0],
      ["Graduate student", 1],
    ]);
  });
});

describe("numeric", () => {
  it("summarizes, counts values and reports invalid answers", () => {
    const d = oneColumn("Age", ["19", "20", "20", "21", "", "twenty", "22"]);
    const a = describeQuestion(d, "Age");
    expect(a.question.detection.needsReview).toBe(true); // 'twenty' makes the column non-numeric, so detection is unsure
    const forced = describeQuestion(oneColumn("Age", ["19", "20", "20", "21", "", "twenty", "22"], { Age: { type: "numeric" } }), "Age");
    const s = forced.stats as NumericStats;
    expect(forced.basis).toEqual({ respondents: 7, valid: 5, missing: 1, invalid: 1 });
    expect(s.invalidResponses).toEqual(["twenty"]);
    expect(s.summary!.mean).toBeCloseTo(102 / 5, 5);
    expect(s.summary!.median).toBe(20);
    expect(s.valueCounts).toEqual([
      { value: 19, count: 1 },
      { value: 20, count: 2 },
      { value: 21, count: 1 },
      { value: 22, count: 1 },
    ]);
  });
});

describe("open-ended and metadata", () => {
  it("keeps every response for quoting and tallies repeats", () => {
    const d = oneColumn("Comments", [
      "I enjoyed the class very much",
      "Too much homework for me",
      "I enjoyed the class very much",
      "",
    ]);
    const a = describeQuestion(d, "Comments");
    const s = a.stats as OpenEndedStats;
    expect(a.question.type).toBe("open_ended");
    expect(s.responses).toHaveLength(3);
    expect(s.distinct).toBe(2);
    expect(s.responseCounts[0].count).toBe(2);
    expect(a.basis).toEqual({ respondents: 4, valid: 3, missing: 1, invalid: 0 });
  });
  it("describes metadata with first and last values", () => {
    const d = oneColumn("Timestamp", ["2026/07/02 10:00:00", "2026/07/02 10:05:00", "2026/07/02 10:09:00"]);
    const a = describeQuestion(d, "Timestamp");
    expect(a.question.type).toBe("metadata");
    expect(a.stats).toMatchObject({ kind: "metadata", distinct: 3, first: "2026/07/02 10:00:00", last: "2026/07/02 10:09:00" });
  });
});

describe("dataset building", () => {
  it("removes completely blank rows and counts them, without dropping any column", () => {
    const ds = buildDataset(
      ["A", "B"],
      [
        { A: "x", B: "" },
        { A: "", B: "" },
        { A: " ", B: "N/A" },
        { A: "y", B: "z" },
      ]
    );
    expect(ds.rows).toHaveLength(2);
    expect(ds.blankRowsDropped).toBe(2);
    expect(ds.questions.map((q) => q.header)).toEqual(["A", "B"]);
    expect(ds.questions.map((q) => q.id)).toEqual(["q1", "q2"]);
  });
  it("describes every column and reports respondents once", () => {
    const profile = describeSurvey(oneColumn("Q", ["a", "b"]));
    expect(profile.respondents).toBe(2);
    expect(profile.questions.map((q) => q.question.header)).toEqual(["No.", "Q"]); // every column is described
  });
});
