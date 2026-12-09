import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { answerGroups } from "../../lib/advice/comparisons";
import { normalizeDeck } from "../../lib/studio/deck";
import { deckGammaPrompt } from "../../lib/studio/gamma";

const { dataset } = analyzeSurveyCsv(readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"));
const GROUP = "Would you recommend AI for English learning?";
const TRUST = "How much do you trust AI-generated English? (1–5)";
const KEY = `${GROUP}\u0000${TRUST}`;
const graph = { kind: "comparison" as const, groupHeader: GROUP, targetHeader: TRUST, groups: answerGroups(dataset, GROUP)! };

const deck = normalizeDeck({
  level: "A2",
  slides: [
    { layout: "title", title: "AI and English learning", subtitle: "How do students use AI?", presenter: "Group 3", date: "9 December 2026", narration: "Hello, we are Group 3." },
    { title: "Trust and recommendation (edited)", bullets: ["Yes group: rated 4 or 5", "", "No group: fewer"], graph, narration: "Students who recommend AI trust it more. MY OWN EDIT." },
    { title: "How useful is AI?", bullets: [], graph: { kind: "question", header: "How useful is AI for English learning? (1–5)" }, narration: "" },
    { title: "Conclusion", bullets: ["Thank you"], narration: "That is all." },
  ],
})!;

describe("Gamma / Felo prompt from the Presentation Studio slides (no AI)", () => {
  it("tells Gamma to put narration in the speaker notes and never on the slides", () => {
    const { prompt } = deckGammaPrompt(dataset, deck, {});
    expect(prompt).toMatch(/^Create exactly 4 presentation slides, in the order given\./);
    expect(prompt).toContain("- Place each narration in the speaker notes of its corresponding slide.");
    expect(prompt).toContain("- Do not display narration on the slides.");
    expect(prompt).toContain("A2 — Basic English");
    expect(prompt.match(/Speaker notes \(narration, not shown on the slide\):/g)).toHaveLength(4);
  });

  it("keeps the title slide, edited text, slide order and narration exactly", () => {
    const { prompt, missingNarration } = deckGammaPrompt(dataset, deck, {});
    const s1 = prompt.split("--- SLIDE 1 ---")[1].split("--- SLIDE 2 ---")[0];
    expect(s1).toContain("Layout: title slide");
    expect(s1).toContain("Title: AI and English learning\nSubtitle: How do students use AI?\nPresenter(s): Group 3\nDate: 9 December 2026");
    expect(s1).toContain("Speaker notes (narration, not shown on the slide):\nHello, we are Group 3.");
    const s2 = prompt.split("--- SLIDE 2 ---")[1].split("--- SLIDE 3 ---")[0];
    expect(s2).toContain("Title: Trust and recommendation (edited)\nBullet points:\n- Yes group: rated 4 or 5\n- No group: fewer\n");
    // Narration only in the notes part, never in the slide content.
    const [content, notes] = s2.split("Speaker notes (narration, not shown on the slide):");
    expect(content).not.toContain("MY OWN EDIT");
    expect(notes).toContain("Students who recommend AI trust it more. MY OWN EDIT.");
    expect(prompt.indexOf("--- SLIDE 3 ---")).toBeLessThan(prompt.indexOf("Title: Conclusion"));
    expect(missingNarration).toEqual([3]);
    expect(prompt.split("--- SLIDE 3 ---")[1]).toMatch(/Speaker notes \(narration, not shown on the slide\):\n\(none\)/);
  });

  it("gives the chart type, categories and exact numbers the student chose", () => {
    const five = deckGammaPrompt(dataset, deck, {}).prompt;
    expect(five).toContain("Chart type: 100% stacked horizontal bar chart");
    expect(five).toContain("Answer categories: 5 original answers");
    expect(five).toMatch(/Group \| n \(answered\) \| 1 \(count\) \| 1 \(%\)/);

    const three = deckGammaPrompt(dataset, deck, { [KEY]: { chart: "grouped", combine: true } }).prompt;
    expect(three).toContain("Chart type: Grouped (side-by-side) bar chart");
    expect(three).toContain("three combined categories (Negative (1+2), Neutral (3), Positive (4+5))");
    // Counts are the original answers added up: compare with the 5-answer table.
    const row5 = five.split("\n").find((l) => l.trim().startsWith("Yes |"))!.trim().split(" | ");
    const row3 = three.split("\n").find((l) => l.trim().startsWith("Yes |"))!.trim().split(" | ");
    const c5 = [2, 4, 6, 8, 10].map((i) => Number(row5[i]));
    expect(row3[1]).toBe(row5[1]); // same n
    expect(Number(row3[2])).toBe(c5[0] + c5[1]);
    expect(Number(row3[4])).toBe(c5[2]);
    expect(Number(row3[6])).toBe(c5[3] + c5[4]);
    expect(row3[3]).toMatch(/^\d+\.\d%$/);
    // A single-question graph uses its real answers too.
    expect(five).toContain("Chart: How useful is AI for English learning? (1–5)");
  });
});
