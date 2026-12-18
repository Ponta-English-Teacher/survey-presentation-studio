import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { buildAdviceRequest } from "../../lib/advice/request";
import { runAdvice } from "../../lib/advice/service";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";
import { buildDeck, editSlide, normalizeDeck, withPlan } from "../../lib/studio/deck";
import {
  CONTENT_SLIDES,
  DURATIONS,
  estimateLength,
  slideRole,
  slideTargets,
  speakingTime,
  targetWords,
  wordCount,
} from "../../lib/studio/duration";
import {
  FIT_SYSTEM_PROMPT,
  buildFitPrompt,
  fitProblem,
  isLevelRequest,
  runLevel,
  validateLevel,
  type LevelRequest,
} from "../../lib/studio/level";
import { applyFittedNarration, cachedEnglish } from "../../lib/studio/language";
import { deckGammaPrompt } from "../../lib/studio/gamma";
import type { ChatClient } from "../../lib/presentation-coach/service";

const CTX = {
  ...DEFAULT_RESEARCH_CONTEXT,
  topic: "AI and English learning",
  researchQuestion: "How do students use AI?",
  hypothesis: "Frequent users trust AI more.",
};
const { dataset, profile } = analyzeSurveyCsv(
  readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"),
);
const YEAR = "Year of study";
const TRUST = "How much do you trust AI-generated English? (1–5)";
const CHECK = "How often do you check AI-generated answers?";
const USEFUL = "How useful is AI for English learning? (1–5)";
const mockCtx = {
  mode: "mock" as const,
  env: {},
  model: "practice",
  maxOutputTokens: 1000,
  createClient: () => {
    throw new Error("no AI in practice mode");
  },
};
const chosen = [
  { groupHeader: YEAR, targetHeader: TRUST },
  { groupHeader: YEAR, targetHeader: CHECK },
  { groupHeader: YEAR, targetHeader: USEFUL },
];
const advicePromise = runAdvice(
  buildAdviceRequest(dataset, profile, CTX, chosen.slice(0, 1)),
  mockCtx,
);
const build = async (duration?: (typeof DURATIONS)[number], narrations = {}) =>
  buildDeck({
    dataset,
    advice: await advicePromise,
    researchContext: CTX,
    narrations,
    chosenComparisons: chosen,
    comparisonDisplays: {},
    duration,
    level: "A2",
  });

describe("presentation length: slides (no AI)", () => {
  it("about 100 words a minute", () => {
    expect(DURATIONS).toEqual([3, 5, 7, 10]);
    expect(targetWords(3)).toBe(300);
    expect(targetWords(10)).toBe(1000);
    expect(speakingTime(250)).toBe("2:30");
    expect(wordCount("In our survey, 6 of 23 (26.1%) agreed.")).toBe(8);
  });

  it("chooses fewer findings for shorter talks, more for longer ones", async () => {
    const advice = await advicePromise;
    // 6 AI findings + 2 chosen comparisons the AI did not discuss = 8 candidates.
    expect(advice.findings).toHaveLength(6);
    for (const d of DURATIONS) {
      const deck = await build(d);
      const content = deck.slides.length - 3; // title, research question, conclusion
      expect(content).toBe(Math.min(CONTENT_SLIDES[d], 8));
      expect(deck.plan).toMatchObject({ duration: d, level: "A2", slidesFor: d });
      expect(deck.plan!.omitted).toHaveLength(8 - content);
      expect(deck.slides[0].layout).toBe("title");
      expect(deck.slides.at(-1)!.title).toBe("Conclusion");
    }
  });

  it("keeps the most meaningful findings first: chosen comparisons and the students' own narration", async () => {
    const short = await build(3);
    const titles = short.slides.map((s) => s.title);
    // The finding on the chosen comparison, and a chosen comparison the AI did not discuss.
    expect(titles[2]).toMatch(/trust AI-generated English.*Year of study/);
    expect(titles[3]).toBe(`${CHECK} — by ${YEAR}`);
    expect(short.plan!.omitted.some((t) => /What our respondents said/.test(t))).toBe(true);
    // A finding the students wrote their own narration for is kept, with that narration.
    const own = await build(3, { "4": { narration: "We think 9 students use AI every week." } });
    const kept = own.slides.find((s) => s.narration.startsWith("We think 9 students"));
    expect(kept).toBeTruthy();
    expect(own.slides.length).toBe(5);
  });

  it("numbers on the slides are unchanged by the selection", async () => {
    const all = await build();
    const short = await build(3);
    for (const s of short.slides.slice(2, -1)) {
      const same = all.slides.find((x) => x.title === s.title)!;
      // Short talks show at most 3 numbers per finding; the ones shown are the same.
      expect(same.bullets.slice(0, s.bullets.length)).toEqual(s.bullets);
      expect(s.bullets.length).toBeLessThanOrEqual(4);
      expect(s.graph).toEqual(same.graph);
    }
  });

  it("without a length every finding gets a slide, as before", async () => {
    const deck = await build();
    expect(deck.slides.length).toBe(2 + 8 + 1);
    expect(deck.plan).toBeUndefined();
  });

  it("the plan is saved with the project and checked when opened", async () => {
    const deck = await build(7);
    const back = normalizeDeck(JSON.parse(JSON.stringify(deck)))!;
    expect(back.plan).toEqual(deck.plan);
    expect(normalizeDeck({ ...deck, plan: { duration: 4, level: "B1" } })!.plan).toBeUndefined();
    expect(normalizeDeck({ ...deck, plan: { duration: 3, level: "Z", omitted: [1, "x"] } })!.plan).toEqual({
      duration: 3,
      level: "B1",
      omitted: ["x"],
    });
    expect(withPlan(deck, { duration: 10 }).plan).toMatchObject({ duration: 10, slidesFor: 7, level: "A2" });
  });

  it("word targets add up to the length, with more words for findings than for the opening", async () => {
    for (const d of DURATIONS) {
      const deck = await build(d);
      const t = slideTargets(deck.slides, d);
      const sum = t.reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - targetWords(d))).toBeLessThanOrEqual(5 * deck.slides.length);
      expect(slideRole(deck.slides[0], 0, deck.slides.length)).toBe("opening");
      expect(slideRole(deck.slides[1], 1, deck.slides.length)).toBe("question");
      expect(slideRole(deck.slides[2], 2, deck.slides.length)).toBe("finding");
      expect(slideRole(deck.slides.at(-1)!, deck.slides.length - 1, deck.slides.length)).toBe("conclusion");
      expect(t[2]).toBeGreaterThan(t[0]);
    }
    const deck = await build(5);
    const e = estimateLength(deck.slides, 5);
    expect(e.target).toBe(500);
    expect(e.words).toBe(deck.slides.reduce((n, s) => n + wordCount(s.narration), 0));
  });
});

// ── Writing the narration for the length ─────────────────────────────────────

async function fitRequest(duration: 3 | 5 = 3): Promise<LevelRequest> {
  const deck = await build(duration);
  const targets = slideTargets(deck.slides, duration);
  return {
    level: "B1",
    duration,
    slides: deck.slides.map((s, n) => ({
      title: s.title,
      bullets: s.bullets,
      narration: s.narration,
      groups: ["1st year", "2nd year", "3rd year", "4th year"],
      role: slideRole(s, n, deck.slides.length),
      target: targets[n],
      ...(n < deck.slides.length - 1 ? { next: deck.slides[n + 1].title } : {}),
    })),
  };
}

describe("presentation length: narration", () => {
  it("accepts length requests and refuses bad ones", async () => {
    const req = await fitRequest();
    expect(isLevelRequest(req)).toBe(true);
    expect(isLevelRequest({ ...req, duration: 4 })).toBe(false);
    expect(isLevelRequest({ ...req, slides: [{ ...req.slides[0], target: -1 }] })).toBe(false);
    expect(isLevelRequest({ ...req, slides: [{ ...req.slides[0], role: "intro" }] })).toBe(false);
  });

  it("the prompt asks for meaningful points, interpretation and transitions, not every statistic", async () => {
    const req = await fitRequest();
    expect(FIT_SYSTEM_PROMPT).toContain("Do not read out every statistic");
    expect(FIT_SYSTEM_PROMPT).toContain("transition to the next slide");
    expect(FIT_SYSTEM_PROMPT).toContain("Use only numbers that are on the slide or in the draft");
    expect(FIT_SYSTEM_PROMPT).toContain("Never say that one thing causes");
    const prompt = buildFitPrompt(req);
    expect(prompt).toContain("TARGET LENGTH: about 3 minutes");
    expect(prompt).toContain("TARGET LEVEL: B1");
    expect(prompt).toMatch(/SLIDE 1 \(opening, about \d+ words\)/);
    expect(prompt).toContain(`Next slide: ${req.slides[1].title}`);
    expect(prompt).toContain("This is the last slide.");
  });

  it("practice mode (no AI): shortens long narration, fills empty slides and adds transitions", async () => {
    const req = await fitRequest();
    const r = await runLevel(req, mockCtx);
    expect(r.source).toBe("mock");
    expect(r.kept).toEqual([]);
    expect(r.narrations[0]).toMatch(/^Hello, everyone\. Today we will talk about our survey: AI and English learning\./);
    r.narrations.slice(0, -1).forEach((n, i) => expect(n).toContain(`Next, let's look at ${req.slides[i + 1].title.replace(/[.。]+$/, "")}`));
    expect(r.narrations.at(-1)).not.toMatch(/Next, let's look/);
    r.narrations.forEach((n) => expect(n.trim()).not.toBe(""));
  });

  it("checks every fitted narration: numbers, groups, clarity and causes", () => {
    const slide = {
      title: "Trust by year",
      bullets: ["1st year: rated 4 or 5, 4 of 8 (50.0%)", "4th year: rated 4 or 5, 1 of 5 (20.0%)"],
      narration: "In our survey, 4 of 8 1st year students (50.0%) trusted AI, but only 20.0% of 4th year students did.",
      groups: ["1st year", "4th year"],
      role: "finding" as const,
      target: 60,
      next: "Checking AI answers",
    };
    expect(fitProblem(slide, "Half of the 1st year students, 50.0%, trusted AI. Next, let's look at checking AI answers.")).toBeNull();
    // Dropping a number to save time is fine.
    expect(fitProblem(slide, "In our survey, 1st year students trusted AI more than 4th year students.")).toBeNull();
    expect(fitProblem(slide, "In our survey, 60% of 1st year students trusted AI.")).toMatch(/not on this slide/);
    expect(fitProblem(slide, "In our survey, 20.0% of 1st year students trusted AI.")).toMatch(/different group/);
    expect(fitProblem(slide, "They are more trusting. 1st year students trusted AI.")).toMatch(/unclear/);
    expect(fitProblem(slide, "Being a 1st year student causes trust in AI.")).toMatch(/cause/);
    expect(fitProblem(slide, "")).toMatch(/empty/);
  });

  it("one AI request; a narration that fails its check keeps the old one", async () => {
    const req = await fitRequest();
    const good = req.slides.map((s) => `Our slide is about ${s.title.replace(/[0-9]/g, "")}.`);
    good[2] = "In our survey, 99.9% of students trusted AI.";
    const create = vi.fn().mockResolvedValue({
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ narrations: good }) } }],
    });
    const client = { chat: { completions: { create } } } as unknown as ChatClient;
    const r = await runLevel(req, { mode: "ai", env: {}, model: "gpt-6.2-sol", maxOutputTokens: 1000, createClient: () => client });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].messages[0].content).toBe(FIT_SYSTEM_PROMPT);
    expect(r.narrations[2]).toBe(req.slides[2].narration);
    expect(r.kept).toEqual([{ index: 2, reason: expect.stringMatching(/not on this slide/) }]);
    expect(r.narrations[0]).toBe(good[0]);
  });

  it("the wrong number of narrations changes nothing", async () => {
    const req = await fitRequest();
    const r = validateLevel({ narrations: ["x"] }, req, "ai");
    expect(r.narrations).toEqual(req.slides.map((s) => s.narration));
  });

  it("applies the narration (empty slides too), keeps it editable and keeps Gamma / Felo export working", async () => {
    const deck = await build(3);
    const req = await fitRequest();
    const { narrations } = await runLevel(req, mockCtx);
    const edited = editSlide(deck, 1, { title: deck.slides[1].title }); // unchanged narration
    const done = applyFittedNarration(edited, deck.slides, narrations, "B1", [3]);
    expect(done.level).toBe("B1");
    done.slides.forEach((s, i) => expect(s.narration).toBe(i === 3 ? deck.slides[3].narration : narrations[i]));
    // The level is remembered, so switching back to it needs no AI.
    expect(cachedEnglish(done, "B1")).not.toBeNull();
    // Still editable.
    expect(editSlide(done, 0, { narration: "Hi!" }).slides[0].narration).toBe("Hi!");
    // Gamma / Felo: the narration goes into the speaker notes; slide numbers unchanged.
    const prompt = deckGammaPrompt(dataset, done, {}).prompt;
    expect(prompt).toContain(narrations[0]);
    for (const s of done.slides) for (const b of s.bullets) expect(prompt).toContain(b);
  });
});
