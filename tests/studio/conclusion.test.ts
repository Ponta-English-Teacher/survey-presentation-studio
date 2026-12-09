import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { buildAdviceRequest } from "../../lib/advice/request";
import { runAdvice } from "../../lib/advice/service";
import { validateAdvice } from "../../lib/advice/validate";
import { gammaPrompt } from "../../lib/advice/gamma";
import { buildConclusion, conclusionV1 } from "../../lib/studio/conclusion";
import { presentedVerdict, researchFit } from "../../lib/research-fit";
import {
  buildDeck,
  normalizeDeck,
  upgradeConclusion,
} from "../../lib/studio/deck";
import { deckGammaPrompt } from "../../lib/studio/gamma";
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

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

describe("the conclusion: short, overall, English only (no AI)", () => {
  const c = buildConclusion({
    dataset,
    advice,
    researchContext: CTX,
    chosenComparisons: chosen,
  });

  it("has 3–4 short bullets that summarise what we learned, without detailed numbers or question labels", () => {
    expect(advice.findings).toHaveLength(2); // both passed the number checker
    expect(c.bullets).toEqual([
      "Most students in our survey find AI useful, but fewer trust it",
      "Frequent users recommend AI more", // a finding about a chosen comparison comes first
      "Useful but not fully trusted",
      "Our hypothesis was partly supported",
    ]);
    for (const b of c.bullets) {
      expect(b).not.toMatch(/\d+(\.\d+)?%|\d+ of \d+/);
      expect(b).not.toMatch(/\b[qCR]\d+\b|["“”]/);
    }
  });

  it("has a natural narration of about 60–100 words, without repeating the question, hypothesis and every finding", () => {
    const n = words(c.narration);
    expect(n).toBeGreaterThanOrEqual(40);
    expect(n).toBeLessThanOrEqual(100);
    expect(c.narration).toContain(
      "Most students in our survey find AI useful, but fewer trust it.",
    );
    expect(c.narration).toContain("Our hypothesis was partly supported.");
    expect(c.narration).not.toContain("Our research question was");
    expect(c.narration).not.toContain(CTX.hypothesis);
    expect(c.narration).not.toContain(advice.hypothesis.explanation);
    expect(c.narration).not.toMatch(/\bcause|leads? to|prove/i);
  });

  it("never mixes in Japanese or quoted question wording", () => {
    const mixed = {
      ...advice,
      overview:
        "多くの学生がAIを使っています。 Students in our survey use AI for many tasks.",
      findings: [
        { ...advice.findings[0], title: "「翻訳」 is the most common use" },
        ...advice.findings.slice(1),
      ],
    };
    const m = buildConclusion({
      dataset,
      advice: mixed,
      researchContext: CTX,
      chosenComparisons: chosen,
    });
    expect([...m.bullets, m.narration].join(" ")).not.toMatch(
      /[\u3040-\u30ff\u3400-\u9fff]/,
    );
    expect(m.bullets[0]).toBe("Students in our survey use AI for many tasks");
    // Decimals are not split as sentence ends.
    const dec = buildConclusion({
      dataset,
      advice: {
        ...advice,
        overview:
          "About 65.6% of our respondents find AI useful. Fewer trust it.",
      },
      researchContext: CTX,
      chosenComparisons: chosen,
    });
    expect(dec.bullets[0]).toBe(
      "About 65.6% of our respondents find AI useful",
    );
  });

  it("is meaningful in practice mode too (no practice-mode example text, no quoted question wording)", async () => {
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
    expect(m.bullets.length).toBeGreaterThanOrEqual(1);
    expect(m.bullets.length).toBeLessThanOrEqual(4);
    expect([...m.bullets, m.narration].join(" ")).not.toMatch(
      /Practice mode|["“”]/,
    );
    expect(words(m.narration)).toBeLessThanOrEqual(100);
    // Nothing presentable in the practice example: no empty promise of "what we learned".
    if (
      m.bullets[0] ===
      "Our survey shows clear patterns in how our respondents answered"
    )
      expect(m.narration).not.toContain("here is what we learned");
  });

  it("appears on the Studio slide, editable, and in both Gamma / Felo prompts (narration only in speaker notes)", () => {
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
    const p = deckGammaPrompt(dataset, deck, {}).prompt;
    const s = p.split(`--- SLIDE ${deck.slides.length} ---`)[1];
    const [content, notes] = s.split(
      "Speaker notes (narration, not shown on the slide):",
    );
    expect(content).toContain(
      "Title: Conclusion\nBullet points:\n- Most students in our survey find AI useful, but fewer trust it",
    );
    expect(content).not.toContain("To conclude");
    expect(notes).toContain(
      "To conclude, here is what we learned from our survey.",
    );
    const g = gammaPrompt(dataset, advice, CTX, chosen);
    expect(g).not.toContain("presenters will add");
    expect(g).toContain(
      "Title: Conclusion\nOn-slide text: Most students in our survey find AI useful, but fewer trust it",
    );
  });

  it("upgrades an unchanged older conclusion (first or long version), but never one the students edited", () => {
    const first = normalizeDeck({
      slides: [
        { title: "x" },
        {
          title: "Conclusion",
          bullets: ["Our hypothesis was partly supported."],
          narration: [advice.overview, advice.hypothesis.explanation].join(" "),
        },
      ],
    })!;
    expect(upgradeConclusion(first, advice, c).slides[1]).toMatchObject({
      bullets: c.bullets,
      narration: c.narration,
    });
    const v1 = conclusionV1({
      dataset,
      advice,
      researchContext: CTX,
      chosenComparisons: chosen,
    });
    const long = normalizeDeck({
      slides: [
        { title: "x" },
        { title: "Conclusion", bullets: v1.bullets, narration: v1.narration },
      ],
    })!;
    expect(upgradeConclusion(long, advice, c, v1).slides[1]).toMatchObject({
      bullets: c.bullets,
      narration: c.narration,
    });
    const edited = normalizeDeck({
      slides: [
        { title: "x" },
        {
          title: "Conclusion",
          bullets: v1.bullets,
          narration: v1.narration + " Our own sentence.",
        },
      ],
    })!;
    expect(upgradeConclusion(edited, advice, c, v1)).toBe(edited);
  });
});

describe("a research question and hypothesis that do not fit the survey", () => {
  const china = analyzeSurveyCsv(
    readFileSync("tests/fixtures/china-contact.csv", "utf8"),
  );
  const AI_CTX = {
    ...CTX,
    topic: "AI and English learning",
    researchQuestion:
      "How do university students use AI tools for English learning?",
    hypothesis:
      "Students who use AI tools more often trust AI-generated English more.",
  };
  const chinaReq = buildAdviceRequest(china.dataset, china.profile, AI_CTX);
  // What a model forced to choose said: "not supported", with a diagnostic explanation.
  const forced = validateAdvice(
    {
      overview:
        "Students with personal contact tend to have more positive impressions of Chinese people.",
      hypothesis: {
        verdict: "not supported",
        explanation:
          "Your questionnaire does not ask about AI, so this cannot be checked.",
      },
      findings: [
        {
          title: "Contact goes with more positive impressions",
          kind: "comparison",
          evidence: [],
          whatWeCanSay: [
            {
              kind: "interpretation",
              text: "This suggests that personal contact may be related to more positive impressions.",
            },
          ],
          discussion: [],
          graphs: [],
          writtenAnswers: null,
        },
      ],
    },
    chinaReq,
    { source: "ai", model: "test" },
  );

  it("is detected without AI, and a matching setup is not flagged", () => {
    expect(researchFit(china.dataset, AI_CTX)).toEqual({
      question: "mismatch",
      hypothesis: "mismatch",
    });
    const ok = {
      ...CTX,
      researchQuestion:
        "Does personal contact relate to impressions of Chinese people?",
      hypothesis:
        "Students with personal contact have more positive impressions.",
    };
    expect(researchFit(china.dataset, ok)).toEqual({
      question: "match",
      hypothesis: "match",
    });
    expect(researchFit(dataset, CTX)).toEqual({
      question: "match",
      hypothesis: "match",
    });
  });

  it("the hypothesis is 'cannot be evaluated', never 'not supported'", () => {
    expect(
      presentedVerdict(forced, researchFit(china.dataset, AI_CTX, forced)),
    ).toBe("cannot be evaluated");
    // The AI's own "cannot be evaluated" is respected too.
    const own = {
      ...forced,
      hypothesis: { verdict: "cannot be evaluated" as const, explanation: "" },
    };
    expect(
      researchFit(
        china.dataset,
        { ...AI_CTX, hypothesis: "Contact matters." },
        own,
      ).hypothesis,
    ).toBe("mismatch");
  });

  it("the presentation has no verdict and no diagnostic message", () => {
    const m = buildConclusion({
      dataset: china.dataset,
      advice: forced,
      researchContext: AI_CTX,
      chosenComparisons: [],
    });
    const all = [...m.bullets, m.narration].join(" ");
    expect(all).not.toMatch(/hypothesis/i);
    expect(all).not.toContain("questionnaire does not ask");
    expect(m.bullets).toEqual([
      "Students with personal contact tend to have more positive impressions of Chinese people",
      "Contact goes with more positive impressions",
    ]);
    const g = gammaPrompt(china.dataset, forced, AI_CTX);
    expect(g.split("Title: Conclusion")[1]).not.toMatch(
      /hypothesis|not supported/i,
    );
  });
});
