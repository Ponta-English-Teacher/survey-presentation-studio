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
};

describe("saving and opening a project", () => {
  it("restores the data, settings, advice, comments, feedback and edited narration exactly", () => {
    const back = importProject(exportProject(state));
    expect(back).toEqual(state);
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
