import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { candidateComparisons, MAX_CHOSEN } from "../../lib/advice/comparisons";
import { ADVICE_SYSTEM_PROMPT, buildAdvicePrompt } from "../../lib/advice/prompt";
import { buildAdviceRequest } from "../../lib/advice/request";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";

const CTX = { ...DEFAULT_RESEARCH_CONTEXT, topic: "AI and English learning", researchQuestion: "How do students use AI?" };
const { dataset, profile } = analyzeSurveyCsv(readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"));
const YEAR = "Year of study";
const TRUST = "How much do you trust AI-generated English? (1–5)";
const CHECK = "How often do you check AI-generated answers?";

describe("comparisons the students chose (Include this comparison in the AI advice)", () => {
  const plain = buildAdviceRequest(dataset, profile, CTX);
  const req = buildAdviceRequest(dataset, profile, CTX, [{ groupHeader: YEAR, targetHeader: TRUST }]);

  it("always sends a chosen comparison first, marked, with every answer as its own group", () => {
    const c = req.comparisons[0];
    expect(c).toMatchObject({ id: "C1", groupHeader: YEAR, targetHeader: TRUST, chosen: true });
    expect(c.groups.map((g) => g.label).sort()).toEqual(["1st year", "2nd year", "3rd year", "4th year"]);
    // Exact counts and percentages within each group, and the combined upper/lower ends.
    expect(c.lines.join("\n")).toMatch(/\d+\/\d+ \(\d+\.\d%\)/);
    expect(c.lines.some((l) => l.startsWith("Upper end"))).toBe(true);
    expect(req.comparisons.filter((x) => x.chosen)).toHaveLength(1);
  });

  it("does not send the same pair twice (either direction)", () => {
    const pairs = req.comparisons.map((c) => [c.groupHeader, c.targetHeader].sort().join("|"));
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(req.comparisons.length).toBeLessThanOrEqual(candidateComparisons(dataset).length + 1);
  });

  it("tells the AI the students chose it and must discuss it", () => {
    expect(buildAdvicePrompt(req)).toContain(`[C1] "${TRUST}" — compared by "${YEAR}" — CHOSEN BY THE STUDENTS`);
    expect(buildAdvicePrompt(plain)).not.toContain("CHOSEN BY THE STUDENTS —");
    expect(ADVICE_SYSTEM_PROMPT).toMatch(/CHOSEN BY THE STUDENTS.*include a finding about each one/);
  });

  it("changes the fingerprint (so the advice page says the advice is out of date), and is unchanged without choices", () => {
    expect(req.fingerprint).not.toBe(plain.fingerprint);
    expect(buildAdviceRequest(dataset, profile, CTX, []).fingerprint).toBe(plain.fingerprint);
  });

  it("ignores choices that cannot be calculated, and sends at most the maximum", () => {
    const bad = buildAdviceRequest(dataset, profile, CTX, [
      { groupHeader: "No such question", targetHeader: TRUST },
      { groupHeader: YEAR, targetHeader: "What is one benefit or concern about AI for English learning?" },
    ]);
    expect(bad.comparisons.some((c) => c.chosen)).toBe(false);
    const many = buildAdviceRequest(
      dataset,
      profile,
      CTX,
      [TRUST, CHECK, "Would you recommend AI for English learning?", "What do you mainly use AI for?", "Which AI tools do you use for English learning?", "How often do you use AI for English learning?"].map((t) => ({ groupHeader: YEAR, targetHeader: t }))
    );
    expect(many.comparisons.filter((c) => c.chosen)).toHaveLength(MAX_CHOSEN);
  });
});
