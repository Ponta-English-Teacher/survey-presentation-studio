import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { buildAdviceRequest } from "../../lib/advice/request";
import { runAdvice } from "../../lib/advice/service";
import { validateAdvice } from "../../lib/advice/validate";
import { gammaPrompt } from "../../lib/advice/gamma";
import {
  buildConclusion,
  comparisonSummaryLine,
} from "../../lib/studio/conclusion";
import {
  buildDeck,
  normalizeDeck,
  upgradeConclusion,
} from "../../lib/studio/deck";
import { deckGammaPrompt } from "../../lib/studio/gamma";
import { numbersIn } from "../../lib/studio/level";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";

const CTX = {
  ...DEFAULT_RESEARCH_CONTEXT,
  topic: "AI and English learning",
  researchQuestion:
    "How do university students use and evaluate AI for English learning?",
  hypothesis: "Students who use AI more often trust it more.",
};
const { dataset, profile } = analyzeSurveyCsv(
  readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"),
);
const FREQ = "How often do you use AI for English learning?";
const REC = "Would you recommend AI for English learning?";
const TRUST = "How much do you trust AI-generated English? (1–5)";
const CHECK = "How often do you check AI-generated answers?";
const YEAR = "Year of study";
const chosen = [
  { groupHeader: FREQ, targetHeader: REC },
  { groupHeader: YEAR, targetHeader: CHECK }, // not discussed by the AI below
];
const req = buildAdviceRequest(dataset, profile, CTX, chosen);
const cid = (t: string, g: string) =>
  req.comparisons.find((c) => c.targetHeader === t && c.groupHeader === g)!.id;

// AI-style advice, checked by the app's number checker like a real answer.
const advice = validateAdvice(
  {
    overview:
      "Most students in our survey find AI useful, but fewer trust it. Frequent users are more positive about AI.",
    hypothesis: {
      verdict: "partly supported",
      explanation:
        "Frequent users were more willing to recommend AI, but trust was similar across groups.",
    },
    findings: [
      {
        title: "Useful but not fully trusted",
        kind: "contrast",
        evidence: [
          "Usefulness (1–5): 65.6% rated 4 or 5",
          "Trust (1–5): 43.8% rated 4 or 5",
        ],
        whatWeCanSay: [
          {
            kind: "observation",
            text: "65.6% of our respondents rated AI as useful (4 or 5), but only 43.8% rated their trust 4 or 5.",
          },
          {
            kind: "interpretation",
            text: "This suggests that students see AI as a helpful tool that still needs checking.",
          },
        ],
        discussion: [],
        graphs: ["q5", "q6"],
        writtenAnswers: null,
      },
      {
        title: "Frequent users recommend AI more",
        kind: "comparison",
        evidence: [
          "Several times a week: 8 of 12 (66.7%) would recommend AI",
          "Daily: 5 of 8 (62.5%) would recommend AI",
        ],
        whatWeCanSay: [
          {
            kind: "observation",
            text: "In our survey, 8 of 12 students who use AI several times a week (66.7%) would recommend it.",
          },
        ],
        discussion: [],
        graphs: [cid(REC, FREQ)],
        writtenAnswers: null,
      },
    ],
  },
  req,
  { source: "ai", model: "test" },
);

describe("the conclusion (from checked findings and chosen comparisons, no AI)", () => {
  const c = buildConclusion({
    dataset,
    advice,
    researchContext: CTX,
    chosenComparisons: chosen,
  });

  it("answers the question, gives the key findings with numbers, the chosen comparisons and the hypothesis verdict", () => {
    expect(advice.findings).toHaveLength(2); // both passed the number checker
    expect(c.bullets[0]).toBe(
      "Most students in our survey find AI useful, but fewer trust it",
    );
    // A finding about a chosen comparison comes first.
    // For a chosen comparison the AI discussed: its headline with the app's exact numbers for every group.
    expect(c.bullets[1]).toBe(
      'Frequent users recommend AI more: chose "Yes" — Never 1 of 3 (33.3%) vs Rarely 2 of 5 (40.0%) vs Once a week 1 of 7 (14.3%) vs Several times a week 8 of 12 (66.7%) vs Daily 5 of 8 (62.5%)',
    );
    expect(c.bullets[2]).toBe(
      "Useful but not fully trusted: Usefulness (1–5): 65.6% rated 4 or 5",
    );
    // The chosen comparison the AI did not discuss, with exact numbers per group.
    expect(c.bullets[3]).toMatch(
      /^How often do you check AI-generated answers\? by Year of study: Often or Always — (\d\w\w year \d+ of \d+ \(\d+\.\d%\)( vs )?){4}$/,
    );
    expect(c.bullets.at(-1)).toBe("Our hypothesis was partly supported");
    expect(c.bullets.length).toBeLessThanOrEqual(6);
  });

  it("explains it more fully in the narration, without causes or invented numbers", () => {
    expect(c.narration).toContain(
      "Our research question was: How do university students use and evaluate AI for English learning?",
    );
    expect(c.narration).toContain(
      "In our survey, 8 of 12 students who use AI several times a week (66.7%) would recommend it.",
    );
    // Both chosen comparisons are spoken with the app's exact numbers.
    expect(c.narration).toContain(
      'In the comparisons we chose: Would you recommend AI for English learning? by How often do you use AI for English learning?: chose "Yes" — Never 1 of 3 (33.3%)',
    );
    expect(c.narration).toMatch(/How often do you check AI-generated answers\? by Year of study: Often or Always — /);
    expect(c.narration).toContain(
      "Our hypothesis was: Students who use AI more often trust it more. Our data partly supports this hypothesis.",
    );
    expect(c.narration).toContain(
      "Overall, this suggests that students see AI as a helpful tool that still needs checking.",
    );
    expect(c.narration).not.toMatch(/\bcause|leads? to|prove/i);
    // Every number comes from the checked advice, the calculated comparisons or the research context.
    const allowed = new Set(
      numbersIn(
        [
          ...advice.findings.flatMap((f) => [
            ...f.evidence,
            ...f.whatWeCanSay.map((s) => s.text),
          ]),
          advice.overview,
          advice.hypothesis.explanation,
          ...chosen.map((x) => comparisonSummaryLine(dataset, x) ?? ""),
          CTX.researchQuestion,
          CTX.hypothesis,
          TRUST,
        ].join(" "),
      ),
    );
    for (const n of numbersIn([...c.bullets, c.narration].join(" ")))
      expect(allowed.has(n)).toBe(true);
  });

  it("is meaningful in practice mode too (no practice-mode example text)", async () => {
    const mock = await runAdvice(
      buildAdviceRequest(dataset, profile, CTX, chosen),
      {
        mode: "mock",
        env: {},
        model: "practice",
        maxOutputTokens: 1,
        createClient: () => {
          throw new Error("no AI");
        },
      },
    );
    const m = buildConclusion({
      dataset,
      advice: mock,
      researchContext: CTX,
      chosenComparisons: chosen,
    });
    expect(m.bullets.length).toBeGreaterThanOrEqual(2);
    expect([...m.bullets, m.narration].join(" ")).not.toContain(
      "Practice mode",
    );
    expect(m.bullets.join(" ")).toMatch(
      /\d+\/\d+ \(\d+\.\d%\)|\d+ of \d+ \(\d+\.\d%\)/,
    );
    expect(m.narration).toContain("Our research question was:");
  });

  it("appears on the Studio slide, editable, and in both Gamma / Felo prompts", () => {
    const deck = buildDeck({
      dataset,
      advice,
      researchContext: CTX,
      narrations: {},
      chosenComparisons: chosen,
      comparisonDisplays: {},
    });
    const last = deck.slides.at(-1)!;
    expect(last).toMatchObject({
      title: "Conclusion",
      bullets: c.bullets,
      narration: c.narration,
    });
    // Studio prompt: bullets on the slide, narration in the speaker notes only.
    const p = deckGammaPrompt(dataset, deck, {}).prompt;
    const s = p.split(`--- SLIDE ${deck.slides.length} ---`)[1];
    const [content, notes] = s.split(
      "Speaker notes (narration, not shown on the slide):",
    );
    expect(content).toContain(
      "Title: Conclusion\nBullet points:\n- Most students in our survey find AI useful, but fewer trust it",
    );
    expect(content).not.toContain("Our research question was:");
    expect(notes).toContain("Our research question was:");
    // Advice-page prompt: real conclusion, no placeholder.
    const g = gammaPrompt(dataset, advice, CTX, chosen);
    expect(g).not.toContain("presenters will add");
    expect(g).toContain(
      "Title: Conclusion\nOn-slide text: Most students in our survey find AI useful, but fewer trust it",
    );
    expect(g).toContain("On-slide text: Our hypothesis was partly supported");
  });

  it("upgrades an unchanged old conclusion, but never one the students edited", () => {
    const oldNarration = [advice.overview, advice.hypothesis.explanation].join(
      " ",
    );
    const old = normalizeDeck({
      slides: [
        { title: "x" },
        {
          title: "Conclusion",
          bullets: ["Our hypothesis was partly supported."],
          narration: oldNarration,
        },
      ],
    })!;
    expect(upgradeConclusion(old, advice, c).slides[1]).toMatchObject({
      bullets: c.bullets,
      narration: c.narration,
    });
    const edited = normalizeDeck({
      slides: [
        { title: "x" },
        {
          title: "Conclusion",
          bullets: ["My own point"],
          narration: oldNarration,
        },
      ],
    })!;
    expect(upgradeConclusion(edited, advice, c)).toBe(edited);
    const editedNarration = normalizeDeck({
      slides: [
        { title: "x" },
        { title: "Conclusion", bullets: [], narration: "We wrote this." },
      ],
    })!;
    expect(upgradeConclusion(editedNarration, advice, c)).toBe(editedNarration);
  });
});
