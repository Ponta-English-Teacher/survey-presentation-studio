/**
 * Estimated OpenAI list prices in US dollars per 1 million tokens, by model.
 * Used only for the teacher page's cost estimate (check the OpenAI dashboard
 * for actual charges). Reasoning models bill their thinking as output tokens,
 * which the recorded output token counts already include.
 *
 * Unknown models fall back to AI_PRICE_INPUT_PER_1M / AI_PRICE_OUTPUT_PER_1M.
 */
export interface Price {
  inputPer1M: number;
  outputPer1M: number;
}

// Longest names first, so "gpt-5-mini" is not priced as "gpt-5".
const PRICES: [string, Price][] = [
  ["gpt-6.2-sol", { inputPer1M: 2, outputPer1M: 10 }],
  ["gpt-6-luna", { inputPer1M: 0.1, outputPer1M: 0.5 }],
  ["gpt-5-nano", { inputPer1M: 0.05, outputPer1M: 0.4 }],
  ["gpt-5-mini", { inputPer1M: 0.25, outputPer1M: 2 }],
  ["gpt-5", { inputPer1M: 1.25, outputPer1M: 10 }],
  ["gpt-4o-mini", { inputPer1M: 0.15, outputPer1M: 0.6 }],
  ["gpt-4o", { inputPer1M: 2.5, outputPer1M: 10 }],
  ["gpt-4.1-nano", { inputPer1M: 0.1, outputPer1M: 0.4 }],
  ["gpt-4.1-mini", { inputPer1M: 0.4, outputPer1M: 1.6 }],
  ["gpt-4.1", { inputPer1M: 2, outputPer1M: 8 }],
];

/** The price for a model ("gpt-5", "gpt-5-2025-08-07", …), or the fallback for unknown models. */
export function priceFor(
  model: string,
  fallback: Price,
): Price & { known: boolean } {
  const m = model.trim().toLowerCase();
  const hit = PRICES.find(([name]) => m === name || m.startsWith(`${name}-`));
  return hit ? { ...hit[1], known: true } : { ...fallback, known: false };
}

export const costUSD = (input: number, output: number, p: Price) =>
  (input * p.inputPer1M + output * p.outputPer1M) / 1_000_000;
