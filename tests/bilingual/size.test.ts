import { describe, expect, it } from "vitest";
import { buildAdviceRequest } from "../../lib/advice/request";
import { runAdvice } from "../../lib/advice/service";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";
import { analyzeSurveyCsv } from "../../lib/engine";
import { buildDeck } from "../../lib/studio/deck";
import { withLang } from "../../lib/studio/language";
import { pendingWork } from "../../lib/studio/pending";
import { buildTranslatePrompt, isTranslateRequest, sentencesOf, TRANSLATE_SYSTEM_PROMPT } from "../../lib/studio/translate";
import { estimateTokens, usageConfig } from "../../lib/usage/limits";
import { readFileSync } from "node:fs";

const { dataset, profile } = analyzeSurveyCsv(readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"));

describe("a complete deck built from the advice", () => {
  it("fits in one request within the existing input limit", async () => {
    const context = { ...DEFAULT_RESEARCH_CONTEXT, topic: "AI and English", researchQuestion: "How do students use AI?", hypothesis: "Frequent users trust AI more." };
    const advice = await runAdvice(buildAdviceRequest(dataset, profile, context, []), { mode: "mock", env: {}, model: "practice", maxOutputTokens: 1, createClient: () => { throw new Error("no AI"); } });
    const deck = buildDeck({ dataset, advice, researchContext: context, narrations: {}, chosenComparisons: [], comparisonDisplays: {} });
    const request = pendingWork(dataset, withLang(deck, { slide: "both", narration: "both", furigana: true }));
    expect(isTranslateRequest(request)).toBe(true);
    const tokens = estimateTokens(TRANSLATE_SYSTEM_PROMPT.length + buildTranslatePrompt(request).length);
    console.log(`slides ${deck.slides.length}, estimated input tokens ${tokens}`);
    expect(tokens).toBeLessThan(usageConfig({}).maxInputTokens);
  });

  it("keeps quoted survey questions inside their sentence", () => {
    expect(sentencesOf('Answers to "How much do you trust AI? (1–5)" differed. "Is it useful?" was also asked. We agree.')).toEqual([
      'Answers to "How much do you trust AI? (1–5)" differed.',
      '"Is it useful?" was also asked.',
      "We agree.",
    ]);
  });
});
