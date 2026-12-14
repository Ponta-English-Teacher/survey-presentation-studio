import { describe, expect, it } from "vitest";
import { priceFor } from "../../lib/usage/pricing";
import { MemoryStore } from "../../lib/usage/store";
import { recordUsage, usageConfig, usageSummary } from "../../lib/usage/limits";
import { featureModel } from "../../lib/ai-protection";

const FALLBACK = { inputPer1M: 2.5, outputPer1M: 10 };

describe("teacher page cost estimate uses each function's own model", () => {
  it("knows the models the app uses, including dated names, and does not price gpt-5-mini as gpt-5", () => {
    expect(priceFor("gpt-5", FALLBACK)).toMatchObject({ inputPer1M: 1.25, outputPer1M: 10, known: true });
    expect(priceFor("gpt-5-2025-08-07", FALLBACK)).toMatchObject({ inputPer1M: 1.25, outputPer1M: 10 });
    expect(priceFor("gpt-5-mini", FALLBACK)).toMatchObject({ inputPer1M: 0.25, outputPer1M: 2 });
    expect(priceFor("gpt-4o", FALLBACK)).toMatchObject({ inputPer1M: 2.5, outputPer1M: 10 });
    expect(priceFor("gpt-4o-mini", FALLBACK)).toMatchObject({ inputPer1M: 0.15, outputPer1M: 0.6 });
    expect(priceFor("some-new-model", { inputPer1M: 3, outputPer1M: 12 })).toMatchObject({ inputPer1M: 3, outputPer1M: 12, known: false });
  });

  it("prices advice, narration and level at gpt-6.2-sol and English help at gpt-6-luna (today's real counts)", async () => {
    const env = {};
    const cfg = usageConfig(env);
    const store = new MemoryStore();
    await recordUsage(store, "advice", { inputTokens: 287_113, outputTokens: 280_666 });
    await recordUsage(store, "express", { inputTokens: 619, outputTokens: 105 });
    const models = Object.fromEntries((["advice", "narration", "level", "express"] as const).map((f) => [f, featureModel(f, env, cfg.model)]));
    expect(models).toEqual({ advice: "gpt-6.2-sol", narration: "gpt-6.2-sol", level: "gpt-6.2-sol", express: "gpt-6-luna" });
    const s = await usageSummary(store, cfg, ["advice", "express"], new Date(), models);
    expect(s.byFeature.advice).toMatchObject({ model: "gpt-6.2-sol", inputPer1M: 2, outputPer1M: 10 });
    expect(s.byFeature.advice.estimatedCostUSD).toBeCloseTo((287_113 * 2 + 280_666 * 10) / 1e6, 8);
    expect(s.byFeature.express.estimatedCostUSD).toBeCloseTo((619 * 0.1 + 105 * 0.5) / 1e6, 8);
    expect(s.estimatedCostUSD).toBeCloseTo(s.byFeature.advice.estimatedCostUSD + s.byFeature.express.estimatedCostUSD, 10);
  });
});
