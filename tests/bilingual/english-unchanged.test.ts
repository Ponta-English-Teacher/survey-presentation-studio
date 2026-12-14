/**
 * The English/English Gamma prompt, captured from the code at 7cea460 before
 * bilingual support was added. It must stay byte-for-byte the same.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { answerGroups } from "../../lib/advice/comparisons";
import { normalizeDeck } from "../../lib/studio/deck";
import { deckGammaPrompt } from "../../lib/studio/gamma";

const { dataset } = analyzeSurveyCsv(readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"));
const GROUP = "Would you recommend AI for English learning?";
const TRUST = "How much do you trust AI-generated English? (1–5)";
const graph = { kind: "comparison" as const, groupHeader: GROUP, targetHeader: TRUST, groups: answerGroups(dataset, GROUP)! };

const raw = {
  level: "B1",
  slides: [
    { id: "a", layout: "title", title: "AI and English learning", subtitle: "How do students use AI?", presenter: "Group 3", date: "9 December 2026", narration: "Hello." },
    { id: "b", title: "Trust", bullets: ["Yes: rated 4 or 5"], graph, narration: "Students who recommend AI trust it more." },
    { id: "c", title: "Usefulness", bullets: [], graph: { kind: "question", header: "How useful is AI for English learning? (1–5)" }, narration: "" },
  ],
};

describe("English default export", () => {
  it("is unchanged from before bilingual support", async () => {
    const { prompt } = deckGammaPrompt(dataset, normalizeDeck(raw)!, {});
    await expect(prompt).toMatchFileSnapshot("./english-gamma.snapshot.txt");
  });
  it("normalizing an older deck adds no new fields", () => {
    expect(Object.keys(normalizeDeck(raw)!).sort()).toEqual(["adviceGeneratedAt", "builtAt", "level", "schema", "slides", "updatedAt"]);
  });
});
