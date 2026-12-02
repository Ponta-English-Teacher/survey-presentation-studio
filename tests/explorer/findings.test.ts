import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv, buildDataset } from "../../lib/engine";
import { parseCsv } from "../../lib/csv";
import {
  buildFinding,
  findingId,
  moveFinding,
  numericHistogram,
  pct,
  refreshFindings,
  SMALL_GROUP_SIZE,
} from "../../lib/explorer/findings";
import { H, toCsv } from "../fixtures/classSurvey";

const { dataset } = analyzeSurveyCsv(toCsv());

describe("formatting", () => {
  it("rounds percentages to one decimal place", () => {
    expect(pct((8 / 14) * 100)).toBe("57.1%");
    expect(pct(50)).toBe("50.0%");
    expect(pct(0)).toBe("0.0%");
  });
});

describe("individual findings", () => {
  it("states exact counts, percentages and the denominator", () => {
    const f = buildFinding(dataset, { kind: "individual", question: H.gender });
    expect(f.error).toBeUndefined();
    expect(f.id).toBe(findingId({ kind: "individual", question: H.gender }));
    expect(f.facts).toContain("14 of 15 respondents gave a usable answer (1 no answer).");
    expect(f.facts).toContain("Female: 8 (57.1% of 14).");
    expect(f.facts).toContain("Male: 6 (42.9% of 14).");
  });

  it("explains that multiple-selection percentages exceed 100%", () => {
    const f = buildFinding(dataset, { kind: "individual", question: H.clubs });
    expect(f.facts.join(" ")).toMatch(/more than 100%/);
    expect(f.facts).toContain("Tennis: selected by 7 of 14 (50.0%).");
  });

  it("states the median for ordinal questions and summary statistics for numbers", () => {
    const agree = buildFinding(dataset, { kind: "individual", question: H.agree });
    expect(agree.facts.some((s) => s.startsWith("Median answer: Agree"))).toBe(true);
    const age = buildFinding(dataset, { kind: "individual", question: H.age });
    expect(age.facts.some((s) => s.startsWith("n = 15: mean 20.2"))).toBe(true);
  });

  it("keeps the full analysis as evidence", () => {
    const f = buildFinding(dataset, { kind: "individual", question: H.food });
    expect(f.evidence?.kind).toBe("individual");
    // Evidence survives JSON (it is stored in the browser and sent to later stages).
    expect(JSON.parse(JSON.stringify(f))).toEqual(f);
  });
});

describe("comparison findings", () => {
  it("reports group sizes, within-group percentages and missing group answers", () => {
    const f = buildFinding(dataset, { kind: "comparison", group: H.gender, target: H.job });
    expect(f.error).toBeUndefined();
    expect(f.facts[0]).toBe(`Respondents grouped by "${H.gender}": Female (n = 8), Male (n = 6).`);
    expect(f.facts).toContain(`1 of 15 respondents did not answer "${H.gender}" and are not in any group.`);
    expect(f.facts).toContain("Female (8 of 8 answered): Yes 4 (50.0%), No 4 (50.0%).");
  });

  it("keeps nearly identical groups (no 'interesting' filter)", () => {
    const f = buildFinding(dataset, { kind: "comparison", group: H.gender, target: H.job });
    expect(f.evidence?.kind).toBe("comparison");
  });

  it("flags small groups without excluding them", () => {
    const f = buildFinding(dataset, { kind: "comparison", group: H.food, target: H.gender });
    if (f.evidence?.kind !== "comparison") throw new Error("expected comparison");
    expect(f.evidence.comparison.groups).toHaveLength(4);
    expect(f.evidence.smallGroups).toEqual(["Less than ¥5,000", "More than ¥20,000"]);
    expect(f.evidence.comparison.groups.every((g) => g.size > 0)).toBe(true);
    expect(SMALL_GROUP_SIZE).toBe(5);
    expect(f.facts.filter((s) => s.startsWith("Small group"))).toHaveLength(2);
  });

  it("never uses causal wording and says so explicitly", () => {
    const f = buildFinding(dataset, { kind: "comparison", group: H.gender, target: H.agree });
    const text = f.facts.join(" ").toLowerCase();
    expect(text).toMatch(/does not show that one question causes the other/);
    expect(text).not.toMatch(/because|leads to|results in|effect of/);
  });

  it("returns an error instead of throwing for an impossible grouping", () => {
    const f = buildFinding(dataset, { kind: "comparison", group: H.age, target: H.gender });
    expect(f.error).toMatch(/grouping needs/);
    expect(f.evidence).toBeNull();
  });
});

describe("selected-findings list", () => {
  const a = buildFinding(dataset, { kind: "individual", question: H.gender });
  const b = buildFinding(dataset, { kind: "individual", question: H.job });
  const c = buildFinding(dataset, { kind: "comparison", group: H.gender, target: H.job });

  it("reorders and ignores moves past either end", () => {
    expect(moveFinding([a, b, c], b.id, -1).map((f) => f.id)).toEqual([b.id, a.id, c.id]);
    expect(moveFinding([a, b, c], c.id, 1).map((f) => f.id)).toEqual([a.id, b.id, c.id]);
  });

  it("recomputes evidence after a manual type correction, keeping the order", () => {
    const { headers, rows } = parseCsv(toCsv());
    const corrected = buildDataset(headers, rows, { [H.gender]: { type: "open_ended" } });
    const refreshed = refreshFindings(corrected, [a, c]);
    expect(refreshed.map((f) => f.id)).toEqual([a.id, c.id]);
    expect(refreshed[0].evidence?.kind).toBe("individual");
    expect(refreshed[1].error).toMatch(/grouping needs/); // gender is no longer a grouping question
  });
});

describe("numericHistogram", () => {
  it("shows one bar per value when there are few values", () => {
    expect(numericHistogram([{ value: 20, count: 2 }, { value: 19, count: 1 }])).toEqual([
      { label: "19", count: 1 },
      { label: "20", count: 2 },
    ]);
  });

  it("bins many values into equal-width ranges without losing anyone", () => {
    const values = Array.from({ length: 30 }, (_, i) => ({ value: i * 1000, count: 1 }));
    const bins = numericHistogram(values);
    expect(bins).toHaveLength(8);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(30);
    expect(bins[bins.length - 1].label).toBe("25375 to 29000");
  });
});
