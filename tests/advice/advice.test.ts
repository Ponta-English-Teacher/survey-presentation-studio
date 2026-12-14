import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { candidateComparisons } from "../../lib/advice/comparisons";
import { gammaPrompt } from "../../lib/advice/gamma";
import { mockAdvice } from "../../lib/advice/mock";
import { buildAdvicePrompt } from "../../lib/advice/prompt";
import { buildAdviceRequest } from "../../lib/advice/request";
import { isReasoningModel, runAdvice } from "../../lib/advice/service";
import type { RawAdvice } from "../../lib/advice/types";
import { adviceEvidence, validateAdvice } from "../../lib/advice/validate";
import { checkClaims } from "../../lib/presentation-coach/claims";
import type { ChatClient } from "../../lib/presentation-coach/service";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";

const CTX = {
  ...DEFAULT_RESEARCH_CONTEXT,
  topic: "AI and English learning",
  researchQuestion:
    "How do university students use and evaluate AI for English learning?",
  hypothesis:
    "Students who use AI more often trust it more and are more willing to recommend it.",
};
const { dataset, profile } = analyzeSurveyCsv(
  readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"),
);
const req = buildAdviceRequest(dataset, profile, CTX);
const qid = (start: string) =>
  req.questions.find((q) => q.header.startsWith(start))!.id;
const cid = (target: string, group: string) =>
  req.comparisons.find(
    (c) => c.targetHeader.startsWith(target) && c.groupHeader.startsWith(group),
  )?.id;

describe("automatic comparisons (calculated by the engine)", () => {
  it("include the meaningful comparisons for the AI and English survey, grouped the natural way", () => {
    expect(cid("Would you recommend", "How often do you use")).toBeTruthy();
    expect(cid("How much do you trust", "How often do you use")).toBeTruthy();
    expect(cid("How confident are you", "How often do you use")).toBeTruthy();
    expect(cid("How useful", "What do you mainly use")).toBeTruthy();
  });

  it("merge long scales into readable groups and give exact numbers", () => {
    const c = req.comparisons.find(
      (x) => x.id === cid("Would you recommend", "How often do you use"),
    )!;
    expect(c.groups.map((g) => g.label)).toEqual([
      "Daily / Several times a week",
      "Once a week",
      "Rarely / Never",
    ]);
    expect(c.lines).toContain(
      '"Yes": 13/20 (65.0%) | 1/7 (14.3%) | 3/8 (37.5%)',
    );
  });

  it("are limited to a manageable number, one direction per pair", () => {
    const all = candidateComparisons(dataset);
    expect(all.length).toBeLessThanOrEqual(24);
    const pairs = all.map((c) =>
      [c.spec.groupHeader, c.spec.targetHeader].sort().join("|"),
    );
    expect(new Set(pairs).size).toBe(pairs.length);
  });
});

describe("the request sent to the AI", () => {
  it("contains every question, the written answers (numbered) and the comparisons", () => {
    const p = buildAdvicePrompt(req);
    expect(req.questions).toHaveLength(10);
    expect(p).toContain(
      'Upper end of the scale ("4" and "5") combined: 21 of 32 (65.6%).',
    );
    expect(p).toContain("R1: It helps me understand difficult grammar.");
    expect(p).toContain(
      "Research question: How do university students use and evaluate AI for English learning?",
    );
    expect(p).toMatch(/\[C1\]/);
  });
});

describe("checking AI advice", () => {
  const raw: RawAdvice = {
    overview: "Students find AI useful but are less sure they can trust it.",
    hypothesis: {
      verdict: "partly supported",
      explanation:
        "65.0% of frequent users would recommend AI, compared with 14.3% of once-a-week users.",
    },
    findings: [
      {
        title: "AI is useful, but students do not fully trust it",
        kind: "contrast",
        evidence: [
          "65.6% rated AI's usefulness 4 or 5.",
          "43.8% rated their trust in AI 4 or 5.",
          "58.2% rated their trust 4 or 5.",
        ],
        whatWeCanSay: [
          {
            kind: "observation",
            text: "In our survey, 21 of 32 respondents rated AI as useful (4 or 5).",
          },
          {
            kind: "observation",
            text: "This may mean that usefulness and trust are different things.",
          },
          {
            kind: "interpretation",
            text: "Using AI causes students to trust it.",
          },
        ],
        discussion: [
          "Why might AI be useful even when we do not fully trust it?",
        ],
        graphs: [qid("How useful"), qid("How much do you trust"), "C999"],
        writtenAnswers: {
          questionId: qid("What is one benefit"),
          theme: "worries about depending on AI or copying",
          responseIds: ["R2", "R2", "R999", "R5"],
        },
      },
      {
        title: "Empty finding",
        kind: "tendency",
        evidence: ["99% of students love AI."],
        whatWeCanSay: [],
        discussion: [],
        graphs: [],
        writtenAnswers: null,
      },
    ],
  };
  const r = validateAdvice(raw, req, { source: "ai", model: "test" });

  it("keeps correct numbers and removes invented ones and causal claims — without template replacements", () => {
    const f = r.findings[0];
    expect(f.evidence).toEqual([
      "65.6% rated AI's usefulness 4 or 5.",
      "43.8% rated their trust in AI 4 or 5.",
    ]);
    expect(f.whatWeCanSay.map((s) => s.text)).toEqual([
      "In our survey, 21 of 32 respondents rated AI as useful (4 or 5).",
      "This may mean that usefulness and trust are different things.",
    ]);
    expect(r.removed.map((x) => x.reason)).toEqual(
      expect.arrayContaining(["number", "tone", "nothing left after checking"]),
    );
    expect(r.findings).toHaveLength(1);
  });

  it("labels speculation as meaning, not fact", () => {
    expect(r.findings[0].whatWeCanSay[1].kind).toBe("interpretation");
  });

  it("counts written answers itself and keeps only real graph ids", () => {
    expect(r.findings[0].written).toMatchObject({
      count: 2,
      total: 35,
      theme: "worries about depending on AI or copying",
    });
    expect(r.findings[0].written!.quotes).toContain(
      "I sometimes copy answers without understanding them.",
    );
    expect(r.findings[0].graphs).toEqual([
      qid("How useful"),
      qid("How much do you trust"),
      qid("What is one benefit"),
    ]);
  });

  it("accepts the comparison numbers in the hypothesis explanation", () => {
    expect(r.hypothesis).toEqual({
      verdict: "partly supported",
      explanation: raw.hypothesis.explanation,
    });
  });

  // Sentences from the first live answer (gpt-4o): correct ones were wrongly removed, and rating numbers must match.
  it("recognises group labels written without spaces and checks which ratings a number covers", () => {
    const live = validateAdvice(
      {
        overview: "",
        hypothesis: { verdict: "mixed", explanation: "" },
        findings: [
          {
            title: "t",
            kind: "comparison",
            evidence: [
              "65% of daily/several times a week users would recommend AI",
              "37.5% of rarely/never users would recommend AI",
              "43.8% of all respondents rated trust as 2",
              "43.8% rated their trust 4 or 5.",
            ],
            whatWeCanSay: [],
            discussion: [],
            graphs: [],
            writtenAnswers: null,
          },
        ],
      },
      req,
      { source: "ai", model: "test" },
    );
    expect(live.findings[0].evidence).toEqual([
      "65% of daily/several times a week users would recommend AI",
      "37.5% of rarely/never users would recommend AI",
      "43.8% rated their trust 4 or 5.",
    ]);
    expect(live.removed.map((x) => x.text)).toEqual([
      "43.8% of all respondents rated trust as 2",
    ]);
  });
});

describe("practice mode and the slide prompt", () => {
  it("practice advice uses only the app's numbers and is clearly labelled", () => {
    const m = validateAdvice(mockAdvice(req), req, {
      source: "mock",
      model: "practice",
    });
    expect(m.source).toBe("mock");
    expect(m.removed).toEqual([]);
    expect(m.findings.length).toBeGreaterThan(0);
  });

  it("the Gamma / Felo prompt has slide facts and chart data but no speech", () => {
    const r = validateAdvice(
      {
        overview: "",
        hypothesis: { verdict: "mixed", explanation: "" },
        findings: [
          {
            title: "Frequent users recommend AI more",
            kind: "comparison",
            evidence: [
              "65.0% of daily or several-times-a-week users would recommend AI.",
            ],
            whatWeCanSay: [
              {
                kind: "observation",
                text: "SPEECH SENTENCE that must not appear.",
              },
            ],
            discussion: ["DISCUSSION that must not appear."],
            graphs: [cid("Would you recommend", "How often do you use")!],
            writtenAnswers: null,
          },
        ],
      },
      req,
      { source: "ai", model: "test" },
    );
    const g = gammaPrompt(dataset, r, CTX);
    expect(g).toContain("Title: Frequent users recommend AI more");
    // A meaningful title slide; the number of respondents is on the research question slide.
    expect(g).toContain(
      "Layout: title slide (large title, no chart)\nTitle: AI and English learning\nSubtitle: How do university students use and evaluate AI for English learning?",
    );
    expect(g).not.toContain("Our Survey Results");
    expect(g).toMatch(
      /Title: Our Research Question\n.*\n.*\nOn-slide text: Our survey: 35 respondents answered \d+ questions/,
    );
    const noTopic = gammaPrompt(dataset, r, {
      ...CTX,
      topic: "",
      researchQuestion: "",
      hypothesis: "",
    });
    expect(noTopic).toContain("Title: Frequent users recommend AI more\n");
    expect(noTopic.split("SLIDE 1")[1]).toContain(
      "Title: Frequent users recommend AI more",
    );
    expect(noTopic).toContain("Title: About Our Survey");
    expect(g).toContain("Daily / Several times a week | 20 | 20 | 13 | 65.0%");
    expect(g).not.toContain("SPEECH SENTENCE");
    expect(g).not.toContain("DISCUSSION");
  });
});

describe("calling the model (fake client, no network)", () => {
  function fake(content: string, finish = "stop") {
    const create = vi.fn(async () => ({
      choices: [{ message: { content }, finish_reason: finish }],
      usage: { prompt_tokens: 7000, completion_tokens: 3000 },
    }));
    return {
      client: { chat: { completions: { create } } } as unknown as ChatClient,
      create,
    };
  }
  const body = JSON.stringify({
    overview: "x",
    hypothesis: { verdict: "mixed", explanation: "" },
    findings: [],
  });

  it("uses temperature for gpt-4o and reasoning effort for reasoning models, with a generous output limit", async () => {
    for (const model of ["gpt-4o", "gpt-6.2-sol"]) {
      const { client, create } = fake(body);
      const r = await runAdvice(req, {
        mode: "ai",
        env: {},
        model,
        maxOutputTokens: 16000,
        createClient: () => client,
      });
      const args = (
        create.mock.calls[0] as unknown as [Record<string, unknown>]
      )[0];
      expect(args.max_completion_tokens).toBe(16000);
      if (isReasoningModel(model))
        expect(args).toMatchObject({ reasoning_effort: "medium" });
      else expect(args).toMatchObject({ temperature: 0.5 });
      expect(r.usage).toEqual({ inputTokens: 7000, outputTokens: 3000 });
    }
  });

  it("reports a cut-off answer as an error instead of showing partial advice", async () => {
    const { client } = fake("{", "length");
    await expect(
      runAdvice(req, {
        mode: "ai",
        env: {},
        model: "gpt-4o",
        maxOutputTokens: 100,
        createClient: () => client,
      }),
    ).rejects.toThrow(/cut off/);
  });
});

describe("model choice", () => {
  it("uses a stronger model for the whole-survey advice, and the general model for short English help", async () => {
    const { featureModel } = await import("../../lib/ai-protection");
    expect(featureModel("advice", {}, "gpt-4o")).toBe("gpt-6.2-sol");
    expect(
      featureModel("advice", { OPENAI_ADVICE_MODEL: "gpt-4.1" }, "gpt-4o"),
    ).toBe("gpt-4.1");
    expect(featureModel("express", {}, "gpt-4o")).toBe("gpt-4o");
  });
});

describe("sentences from the live gpt-5 answer that are correct", () => {
  const index = adviceEvidence(req);
  it.each([
    "Among Daily/Several-times users, 15 of 20 (75.0%) rated usefulness 4 or 5 and 12 of 20 (60.0%) rated trust 4 or 5.",
    "Only 1 of 7 (14.3%) Once-a-week users and 3 of 8 (37.5%) Rarely/Never users said they would recommend AI, compared with 13 of 20 (65.0%) frequent users.",
    "Trust by recommendation (C11): among Not sure, 7 of 10 (70.0%) rated trust 3, and only 2 of 10 (20.0%) rated 4–5.",
    "Most students in our survey use AI regularly for English: 20 of 35 (57.1%) use it Daily or Several times a week, and the top uses are Translation (12 of 32, 37.5%) and Grammar correction (8 of 32, 25.0%). They rate AI as useful (21 of 32, 65.6% rated 4 or 5), but trust is more cautious (14 of 32, 43.8% rated 4 or 5), and they usually check the answers (17 of 32, 53.1% Often/Always; 0 of 32 Never). About half would recommend AI (17 of 35, 48.6%).",
    "Trust upper end (4+5): 4/7 (57.1%) among students with confidence Rated 4–5 vs 3/11 (27.3%) Rated 1–2 (C8)",
    "Students who use AI more often rate it as more useful and trust it more. For usefulness, 15 of 20 (75.0%) Daily/Several-times users rated 4 or 5, compared with 1 of 5 (20.0%) among Rarely/Never (C9). For trust, 12 of 20 (60.0%) Daily/Several-times users rated 4 or 5, compared with 1 of 7 (14.3%) Once-a-week and 1 of 5 (20.0%) Rarely/Never (C3). Frequent users were also more likely to recommend AI: 13 of 20 (65.0%) said Yes vs 1 of 7 (14.3%) Once-a-week and 3 of 8 (37.5%) Rarely/Never (C1).",
  ])("keeps: %s", (text) => {
    expect(checkClaims(text, index)).toBeNull();
  });
  it("still removes a wrong rating", () => {
    expect(
      checkClaims(
        "Among Daily/Several-times users, 15 of 20 (75.0%) rated usefulness 3.",
        index,
      ),
    ).toBe("category");
    expect(
      checkClaims(
        "Among students whose confidence is Rated 1–2, 3 of 11 (27.3%) rated trust 1 or 2.",
        index,
      ),
    ).toBe("category");
  });
});
