import { describe, expect, it, vi } from "vitest";
import { buildCoachPrompt, COACH_SYSTEM_PROMPT } from "../../lib/presentation-coach/prompt";
import { isCoachRequest, isMockMode, runCoach, type ChatClient } from "../../lib/presentation-coach/service";
import type { RawCoachResponse } from "../../lib/presentation-coach/types";
import { E } from "../fixtures/exerciseSurvey";
import { exerciseSetup } from "./helpers";

const { request } = exerciseSetup([{ kind: "comparison", group: E.gender, target: E.exercise }]);

function fakeClient(content: string | null) {
  const create = vi.fn(async () => ({ choices: [{ message: { content } }] }));
  const client: ChatClient = { chat: { completions: { create } } };
  return { client, create };
}

describe("mock mode", () => {
  it("is used whenever there is no API key, or when AI_MOCK is set", () => {
    expect(isMockMode({})).toBe(true);
    expect(isMockMode({ OPENAI_API_KEY: "" })).toBe(true);
    expect(isMockMode({ OPENAI_API_KEY: "sk-test", AI_MOCK: "1" })).toBe(true);
    expect(isMockMode({ OPENAI_API_KEY: "sk-test" })).toBe(false);
  });

  it("never creates an AI client (so no paid request can be made)", async () => {
    const createClient = vi.fn();
    const advice = await runCoach(request, { env: {}, createClient });
    expect(createClient).not.toHaveBeenCalled();
    expect(advice.source).toBe("mock");
    expect(advice.talkingPoints[0].statements.length).toBeGreaterThan(2);
  });
});

describe("AI mode (fake client, no network)", () => {
  it("sends the prompt with a strict schema and checks the answer", async () => {
    const answer: RawCoachResponse = {
      overview: "You have a clear comparison to present.",
      recommendedFindings: [],
      whatWeCanSay: [
        {
          findingKey: "F1",
          statements: [
            { kind: "observation", text: "According to our survey results, 70% of male respondents exercise regularly, compared with 50% of female respondents." },
            { kind: "observation", text: "Only 12% of female respondents play sports." },
            { kind: "interpretation", text: "One possible explanation is that many male respondents play team sports." },
          ],
        },
      ],
      suggestedComparisons: [],
      story: { summary: "Present the comparison.", steps: [{ itemId: "F1", role: "Main result", note: "Lead with the numbers." }] },
    };
    const { client, create } = fakeClient(JSON.stringify(answer));
    const advice = await runCoach(request, { env: { OPENAI_API_KEY: "sk-test" }, createClient: () => client });

    expect(create).toHaveBeenCalledTimes(1);
    const args = (create.mock.calls[0] as unknown as [Record<string, any>])[0];
    expect(args.response_format.json_schema.strict).toBe(true);
    expect(args.messages[0].content).toBe(COACH_SYSTEM_PROMPT);
    expect(args.messages[1].content).toContain("[F1] Comparison");

    expect(advice.source).toBe("ai");
    expect(advice.talkingPoints[0].statements.map((s) => s.text)).toEqual([
      "According to our survey results, 70% of male respondents exercise regularly, compared with 50% of female respondents.",
      "One possible explanation is that many male respondents play team sports.",
    ]);
    expect(advice.removedStatements).toBe(1);
  });

  it("reports an empty AI answer as an error", async () => {
    const { client } = fakeClient(null);
    await expect(runCoach(request, { env: { OPENAI_API_KEY: "sk-test" }, createClient: () => client })).rejects.toThrow(/No response/);
  });
});

describe("prompt", () => {
  it("gives the AI the research context and the exact evidence", () => {
    const prompt = buildCoachPrompt(request);
    expect(prompt).toContain("Research question: How often do students in our class exercise, and why?");
    expect(prompt).toContain("Hypothesis");
    expect(prompt).toContain("Male (10 of 10 answered): Yes 7 (70.0%), No 3 (30.0%).");
    expect(prompt).toContain("difference 20.0 percentage points");
    expect(prompt).toMatch(/\[q\d+\] "Hours of exercise per week"/);
  });

  it("asks for descriptive findings and forbids discouraging caveats", () => {
    expect(COACH_SYSTEM_PROMPT).toMatch(/descriptive results .* are valuable findings/i);
    expect(COACH_SYSTEM_PROMPT).toMatch(/Do NOT mention statistical significance/);
    expect(COACH_SYSTEM_PROMPT).toMatch(/Do not recommend a limitations slide/);
    expect(COACH_SYSTEM_PROMPT).toMatch(/Comparisons between two questions are OPTIONAL/);
    expect(COACH_SYSTEM_PROMPT).not.toMatch(/20 percentage points|fewer than 8|2–4 findings/);
  });
});

describe("request validation", () => {
  it("accepts a built request and rejects junk", () => {
    expect(isCoachRequest(JSON.parse(JSON.stringify(request)))).toBe(true);
    expect(isCoachRequest({})).toBe(false);
    expect(isCoachRequest(null)).toBe(false);
  });
});
