import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeBase } from "../lib/csv";
import { exportProject, importProject, projectFileName } from "../lib/project";
import type { AdviceResult } from "../lib/advice/types";
import { DEFAULT_RESEARCH_CONTEXT } from "../lib/research-context";

const base = analyzeBase(readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"));
const advice = { source: "ai", model: "gpt-5", generatedAt: "2026-12-04T00:00:00.000Z", fingerprint: "f", overview: "o", hypothesis: { verdict: "supported", explanation: "e" }, findings: [{ title: "t", kind: "comparison", evidence: [], whatWeCanSay: [], discussion: [], graphs: [], written: null }], comparisons: [], removed: [] } as unknown as AdviceResult;
const state = {
  base,
  fileName: "survey.csv",
  overrides: { "Year of study": { type: "single_choice" } } as never,
  researchContext: { ...DEFAULT_RESEARCH_CONTEXT, topic: "AI and English", researchQuestion: "How?", hypothesis: "H" },
  advice,
  narrations: {
    "0": {
      comment: "頻繁に使う人ほど信頼している",
      feedback: { source: "ai" as const, feedback: "Yes, you can say that.", betterEnglish: "Frequent users trust AI more.", narration: "AI draft.", removed: [], generatedAt: "2026-12-04T00:00:00.000Z" },
      narration: "AI draft, edited by me.",
    },
  },
  chosenComparisons: [{ groupHeader: "Would you recommend AI for English learning?", targetHeader: "How much do you trust AI-generated English? (1–5)" }],
  savedComparisons: [
    { groupHeader: "Would you recommend AI for English learning?", targetHeader: "How much do you trust AI-generated English? (1–5)" },
    { groupHeader: "Year of study", targetHeader: "How often do you check AI-generated answers?" },
  ],
  comparisonDisplays: { "Year of study\u0000How often do you check AI-generated answers?": { chart: "grouped" as const, combine: true } },
  presentation: {
    schema: 1,
    level: "A2" as const,
    adviceGeneratedAt: "2026-12-04T00:00:00.000Z",
    builtAt: "2026-12-04T00:00:00.000Z",
    updatedAt: "2026-12-04T00:00:00.000Z",
    slides: [
      { id: "s1", title: "Trust by year", bullets: ["1st year (n = 8): rated 4 or 5 4 of 8 (50.0%)"], narration: "Edited by me.", graph: { kind: "comparison" as const, groupHeader: "Year of study", targetHeader: "How much do you trust AI-generated English? (1–5)", groups: [{ label: "1st year", members: ["1st year"] }] } },
      { id: "s2", title: "Conclusion", bullets: [], narration: "", graph: null },
    ],
  },
};

describe("saving and opening a project", () => {
  it("restores the data, settings, advice, comments, feedback and edited narration exactly", () => {
    const back = importProject(exportProject(state));
    expect(back).toEqual(state);
  });

  it("opens older project files that have no chosen comparisons", () => {
    const { chosenComparisons: _a, savedComparisons: _b, ...old } = JSON.parse(exportProject(state));
    const back = importProject(JSON.stringify(old));
    expect(back.chosenComparisons).toEqual([]);
    expect(back.savedComparisons).toEqual([]);
    expect(importProject(JSON.stringify({ ...old, presentation: undefined })).presentation).toBeNull();
  });

  it("gives a readable file name", () => {
    expect(projectFileName(state, new Date("2026-12-04T10:00:00Z"))).toBe("AI-and-English-project-2026-12-04.json");
  });

  it("refuses files that are not projects", () => {
    expect(() => importProject("not json")).toThrow(/not a saved project/);
    expect(() => importProject(JSON.stringify({ app: "other" }))).toThrow(/not a Survey Presentation Studio project/);
    expect(() => importProject(JSON.stringify({ app: "survey-presentation-studio", version: 1 }))).toThrow(/survey data/);
  });
});
