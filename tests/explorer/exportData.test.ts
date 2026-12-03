import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv, compareGroups, describeQuestion } from "../../lib/engine";
import { analysisTable, comparisonTable, fileNameFor, toHtmlTable, toTsv } from "../../lib/explorer/exportData";
import { smallGroupsOf } from "../../lib/explorer/findings";
import { H, toCsv } from "../fixtures/classSurvey";

const { dataset } = analyzeSurveyCsv(toCsv());

describe("analysisTable", () => {
  it("gives counts, percentages and the denominator for a single-choice question", () => {
    const t = analysisTable(describeQuestion(dataset, H.gender));
    expect(t[0]).toEqual([H.gender]);
    expect(t[1]).toEqual(["Answer", "Count", "Percent of answered (n = 14)"]);
    expect(t).toContainEqual(["Female", "8", "57.1%"]);
    expect(t).toContainEqual(["Male", "6", "42.9%"]);
    expect(t).toContainEqual(["Respondents", "15"]);
    expect(t).toContainEqual(["No answer", "1"]);
  });

  it("keeps scale order, including unchosen levels", () => {
    const t = analysisTable(describeQuestion(dataset, H.agree));
    expect(t.slice(2, 7).map((r) => r[0])).toEqual(["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]);
    expect(t[2]).toEqual(["Strongly disagree", "0", "0.0%"]);
  });

  it("explains multiple-selection percentages", () => {
    const t = analysisTable(describeQuestion(dataset, H.clubs));
    expect(t).toContainEqual(["Tennis", "7", "50.0%"]);
    expect(toTsv(t)).toMatch(/more than 100%/);
  });

  it("summarizes numbers", () => {
    const t = analysisTable(describeQuestion(dataset, H.age));
    expect(t).toContainEqual(["Mean", "20.2"]);
    expect(t).toContainEqual(["n", "15"]);
  });
});

describe("comparisonTable", () => {
  it("has one row per group with size, answered, counts and within-group percentages", () => {
    const c = compareGroups(dataset, H.gender, H.job);
    const t = comparisonTable(c);
    expect(t[1]).toEqual(["Group", "Group size", "Answered", "Yes (count)", "Yes (%)", "No (count)", "No (%)"]);
    expect(t[2]).toEqual(["Female", "8", "8", "4", "50.0%", "4", "50.0%"]);
    expect(toTsv(t)).toMatch(/1 of 15 respondents did not answer/);
  });

  it("lists small groups and numeric summaries", () => {
    const c = compareGroups(dataset, H.food, H.age);
    const t = comparisonTable(c, smallGroupsOf(c));
    expect(t[1]).toEqual(["Group", "Group size", "n", "Mean", "Median", "Lowest", "Highest"]);
    expect(t.filter((r) => r[0] === "Small group")).toHaveLength(2);
  });
});

describe("formats", () => {
  it("makes tab-separated text that keeps every cell in its column", () => {
    expect(toTsv([["a\tb", "line1\nline2"], ["1", "2"]])).toBe("a b\tline1 line2\n1\t2");
  });
  it("escapes HTML", () => {
    expect(toHtmlTable([["<b>&"]])).toBe("<table><tr><td>&lt;b&gt;&amp;</td></tr></table>");
  });
  it("makes safe file names, including Japanese titles", () => {
    expect(fileNameFor("What is your gender?")).toBe("what-is-your-gender.png");
    expect(fileNameFor("好きな食べ物は？")).toBe("好きな食べ物は.png");
    expect(fileNameFor("???")).toBe("chart.png");
  });
});
