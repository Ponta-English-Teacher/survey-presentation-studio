import { describe, expect, it, vi } from "vitest";
import {
  buildNarrationPrompt,
  findingContext,
  isNarrationRequest,
  mockNarration,
  runNarration,
  validateNarration,
  type NarrationRequest,
} from "../../lib/advice/narration";
import type { AdviceFinding } from "../../lib/advice/types";
import type { ChatClient } from "../../lib/presentation-coach/service";

const finding: AdviceFinding = {
  title: "Heavier users are more positive",
  kind: "comparison",
  evidence: ["Recommend by frequency (C1): Yes — Daily / Several times a week: 13/20 (65.0%) vs Once a week: 1/7 (14.3%)."],
  whatWeCanSay: [
    { kind: "observation", text: "In our survey, 13 of 20 frequent users (65.0%) would recommend AI." },
    { kind: "interpretation", text: "This suggests that frequent users see more benefits." },
  ],
  discussion: ["Could short training help less-frequent users?"],
  graphs: ["C1"],
  written: { questionId: "q10", question: "Benefit or concern", theme: "depending too much", count: 4, total: 35, quotes: ["I worry that I depend on it too much."] },
};

const req: NarrationRequest = {
  context: { topic: "AI and English", researchQuestion: "How do students use AI?", hypothesis: "Frequent users trust AI more." },
  finding: findingContext(finding),
  comment: "There are variety of the ammount and freqnesncy among students.",
};

describe("narration request", () => {
  it("separates facts and meanings and sends the whole finding with the student's idea", () => {
    expect(req.finding.facts).toEqual(["In our survey, 13 of 20 frequent users (65.0%) would recommend AI."]);
    expect(req.finding.meanings).toEqual(["This suggests that frequent users see more benefits."]);
    const p = buildNarrationPrompt({ ...req, draft: "My edited narration. I added this myself." });
    for (const s of ["Heavier users are more positive", "13/20 (65.0%)", "4 of 35", "Could short training", "ammount", "I added this myself", "Research question"]) {
      expect(p).toContain(s);
    }
  });

  it("accepts a normal request and refuses empty or oversized ones", () => {
    expect(isNarrationRequest(req)).toBe(true);
    expect(isNarrationRequest({ ...req, comment: "  " })).toBe(false);
    expect(isNarrationRequest({ ...req, comment: "x".repeat(1501) })).toBe(false);
    expect(isNarrationRequest({ ...req, finding: { ...req.finding, evidence: "x" } })).toBe(false);
  });
});

describe("checking the AI's narration", () => {
  it("keeps the finding's numbers, removes invented ones — without replacements", () => {
    const r = validateNarration(
      {
        feedback: "Yes, you can say that. 65.0% of frequent users would recommend AI.",
        betterEnglish: "Students vary in how often they use AI.",
        narration:
          "Students vary in how often they use AI. In our survey, 13 of 20 frequent users would recommend it, compared with 1 of 7 weekly users. About 80% of students use AI every day. This suggests that frequent users see more benefits.",
      },
      req,
      "ai"
    );
    expect(r.feedback).toBe("Yes, you can say that. 65.0% of frequent users would recommend AI.");
    expect(r.narration).toBe(
      "Students vary in how often they use AI. In our survey, 13 of 20 frequent users would recommend it, compared with 1 of 7 weekly users. This suggests that frequent users see more benefits."
    );
    expect(r.removed).toEqual(["About 80% of students use AI every day."]);
  });

  it("practice mode builds an example from the finding, clearly labelled", () => {
    const r = validateNarration(mockNarration(req), req, "mock");
    expect(r.source).toBe("mock");
    expect(r.feedback).toContain("Practice mode");
    expect(r.narration).toContain("13 of 20");
    expect(r.removed).toEqual([]);
  });
});

describe("calling the model (fake client, no network)", () => {
  it("sends one request with the schema and returns all three parts", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({ feedback: "Yes, you can say that.", betterEnglish: "Students vary.", narration: "Students vary. 65.0% would recommend AI." }) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 900, completion_tokens: 300 },
    });
    const client = { chat: { completions: { create } } } as unknown as ChatClient;
    const r = await runNarration(req, { mode: "ai", env: {}, model: "gpt-5", maxOutputTokens: 8000, createClient: () => client });
    expect(create).toHaveBeenCalledTimes(1);
    const args = create.mock.calls[0][0];
    expect(args.reasoning_effort).toBe("medium");
    expect(args.response_format.json_schema.name).toBe("narration_feedback");
    expect(r).toMatchObject({ source: "ai", feedback: "Yes, you can say that.", betterEnglish: "Students vary.", narration: "Students vary. 65.0% would recommend AI." });
  });
});
