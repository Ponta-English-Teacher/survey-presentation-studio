/**
 * The models in use and the parameters each one is sent. gpt-5 was shut down
 * on 2026-12-11 and gpt-4o follows on 2027-01-14. No network: fake clients.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_ADVICE_MODEL, featureModel, AI_FEATURES, type AiFeature } from "../../lib/ai-protection";
import { isReasoningModel } from "../../lib/advice/service";
import { runExpress } from "../../lib/presentation-builder/express";
import { modelFor } from "../../lib/presentation-coach/service";
import { priceFor } from "../../lib/usage/pricing";
import { usageConfig } from "../../lib/usage/limits";

const general = usageConfig({}).model;

async function expressArgs(env: Record<string, string>) {
  let sent: any;
  await runExpress(
    { text: "I think it is good.", slideTitle: "AI", facts: [] },
    {
      env: { OPENAI_API_KEY: "sk-test-not-real", ...env },
      maxOutputTokens: 600,
      createClient: () => ({ chat: { completions: { create: async (a: any) => ((sent = a), { choices: [{ message: { content: '{"english":"I think it is good.","note":""}' } }] } as any) } } }),
    },
  );
  return sent;
}

describe("models", () => {
  it("uses supported models for every feature, with known prices", () => {
    expect(DEFAULT_ADVICE_MODEL).toBe("gpt-6.2-sol");
    expect(general).toBe("gpt-6-luna");
    expect(modelFor({})).toBe("gpt-6-luna");
    for (const f of Object.keys(AI_FEATURES) as AiFeature[]) {
      const model = featureModel(f, {}, general);
      expect(["gpt-6.2-sol", "gpt-6-luna"]).toContain(model);
      expect(priceFor(model, { inputPer1M: 9, outputPer1M: 9 }).known).toBe(true);
    }
  });

  it("treats GPT-6 as reasoning models (no temperature)", () => {
    expect(isReasoningModel("gpt-6.2-sol")).toBe(true);
    expect(isReasoningModel("gpt-6-luna")).toBe(true);
    expect(isReasoningModel("gpt-4o")).toBe(false);
  });

  it("asks for short English help without reasoning or temperature", async () => {
    const sent = await expressArgs({});
    expect(sent).toMatchObject({ model: "gpt-6-luna", reasoning_effort: "none", max_completion_tokens: 600 });
    expect(sent).not.toHaveProperty("temperature");
  });

  it("still sends temperature if an older model is configured", async () => {
    const sent = await expressArgs({ OPENAI_MODEL: "gpt-4o-mini" });
    expect(sent).toMatchObject({ temperature: 0.2 });
    expect(sent).not.toHaveProperty("reasoning_effort");
  });
});
