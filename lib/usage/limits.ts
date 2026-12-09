/**
 * AI usage limits and monitoring.
 *
 * Every live AI request must pass three counters, all kept in the shared
 * usage store (so they hold across server instances):
 *   - per session per day        AI_LIMIT_SESSION_PER_DAY   (default 30)
 *   - whole app per day          AI_LIMIT_GLOBAL_PER_DAY    (default 300)
 *   - whole project period       AI_LIMIT_TOTAL             (default 2000)
 * A request is counted when it is allowed (before the AI is called), so a
 * failed paid call still counts — the safe side for cost.
 *
 * Practice-mode requests are free: they are recorded for the teacher but do
 * not use up any allowance.
 */
import type { Env, UsageStore } from "./store";
import { costUSD, priceFor } from "./pricing";

export interface UsageConfig {
  perSessionDay: number;
  globalDay: number;
  total: number;
  timeZone: string;
  model: string;
  /** Estimated price in US dollars per 1 million tokens. */
  inputPer1M: number;
  outputPer1M: number;
  maxInputTokens: number;
}

function positive(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0
    ? n
    : fallback;
}

export const DEFAULT_MODEL = "gpt-4o";

export function usageConfig(env: Env): UsageConfig {
  return {
    perSessionDay: positive(env.AI_LIMIT_SESSION_PER_DAY, 30),
    globalDay: positive(env.AI_LIMIT_GLOBAL_PER_DAY, 300),
    total: positive(env.AI_LIMIT_TOTAL, 2000),
    timeZone: env.AI_TIMEZONE || "Asia/Tokyo",
    model: env.OPENAI_MODEL || DEFAULT_MODEL,
    // Defaults are gpt-4o list prices; check the current OpenAI price list and set these for your model.
    inputPer1M: positive(env.AI_PRICE_INPUT_PER_1M, 2.5),
    outputPer1M: positive(env.AI_PRICE_OUTPUT_PER_1M, 10),
    maxInputTokens: positive(env.AI_MAX_INPUT_TOKENS, 16000),
  };
}

/** Rough token estimate (about 4 characters per token for English). Deliberately on the generous side. */
export function estimateTokens(chars: number): number {
  return Math.ceil(chars / 3.5);
}

export function dayString(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// Short keys; the Redis store adds USAGE_KEY_PREFIX (default "survey-presentation-studio:").
const P = "ai:";
const DAY_TTL = 3 * 86_400;
export const keys = {
  session: (sid: string, day: string) => `${P}session:${sid}:${day}`,
  day: (day: string) => `${P}day:${day}`,
  total: `${P}total`,
  stats: `${P}stats`,
  login: (who: string, hour: string) => `${P}login:${who}:${hour}`,
  /** Wrong class codes only (successful sign-ins are not counted). */
  loginFailures: (who: string, hour: string) => `${P}loginfail:${who}:${hour}`,
  health: `${P}health`,
};

export type LimitReason = "session_day" | "global_day" | "total";

export const LIMIT_MESSAGES: Record<LimitReason, string> = {
  session_day:
    "You have used today's AI help for this device. Please try again tomorrow — everything else in the app still works.",
  global_day:
    "The class has used today's AI allowance. Please try again tomorrow — everything else in the app still works.",
  total:
    "The AI allowance for this course has been used up. Everything else in the app still works.",
};

/**
 * Counts one live AI request, or refuses it. If any limit would be exceeded,
 * the counters are put back and the reason is returned.
 */
export async function reserveRequest(
  store: UsageStore,
  cfg: UsageConfig,
  sid: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; reason: LimitReason }> {
  const day = dayString(now, cfg.timeZone);
  const steps: {
    key: string;
    limit: number;
    reason: LimitReason;
    ttl?: number;
  }[] = [
    {
      key: keys.session(sid, day),
      limit: cfg.perSessionDay,
      reason: "session_day",
      ttl: DAY_TTL,
    },
    {
      key: keys.day(day),
      limit: cfg.globalDay,
      reason: "global_day",
      ttl: DAY_TTL,
    },
    { key: keys.total, limit: cfg.total, reason: "total" },
  ];
  const done: string[] = [];
  for (const s of steps) {
    const value = await store.incr(s.key, 1, s.ttl);
    done.push(s.key);
    if (value > s.limit) {
      for (const k of done) await store.incr(k, -1);
      return { ok: false, reason: s.reason };
    }
  }
  return { ok: true };
}

export async function recordUsage(
  store: UsageStore,
  feature: string,
  u: { inputTokens: number; outputTokens: number; error?: boolean },
): Promise<void> {
  await store.hincr(keys.stats, {
    [`${feature}.requests`]: 1,
    [`${feature}.input`]: u.inputTokens,
    [`${feature}.output`]: u.outputTokens,
    [`${feature}.errors`]: u.error ? 1 : 0,
  });
}

export async function recordPractice(
  store: UsageStore,
  feature: string,
): Promise<void> {
  await store.hincr(keys.stats, { [`${feature}.practice`]: 1 });
}

export interface FeatureUsage {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  errors: number;
  practice: number;
  estimatedCostUSD: number;
  /** The model this function uses, and the price the estimate is based on. */
  model: string;
  inputPer1M: number;
  outputPer1M: number;
}

export interface UsageSummary {
  day: string;
  limits: { perSessionDay: number; globalDay: number; total: number };
  used: { today: number; total: number };
  remaining: { today: number; total: number };
  byFeature: Record<string, FeatureUsage>;
  tokens: { input: number; output: number };
  estimatedCostUSD: number;
  pricing: { model: string; inputPer1M: number; outputPer1M: number };
  storage: "redis" | "memory";
}

/**
 * @param models the model each AI function uses (e.g. advice → gpt-5); functions not
 *   listed use the general model. Each function's cost uses its own model's price.
 */
export async function usageSummary(
  store: UsageStore,
  cfg: UsageConfig,
  features: string[],
  now = new Date(),
  models: Record<string, string> = {},
): Promise<UsageSummary> {
  const day = dayString(now, cfg.timeZone);
  const [today, total, stats] = await Promise.all([
    store.get(keys.day(day)),
    store.get(keys.total),
    store.hgetall(keys.stats),
  ]);
  const byFeature: Record<string, FeatureUsage> = {};
  const names = new Set([
    ...features,
    ...Object.keys(stats).map((k) => k.split(".")[0]),
  ]);
  for (const f of names) {
    const g = (field: string) => stats[`${f}.${field}`] ?? 0;
    const model = models[f] ?? cfg.model;
    const price = priceFor(model, {
      inputPer1M: cfg.inputPer1M,
      outputPer1M: cfg.outputPer1M,
    });
    byFeature[f] = {
      requests: g("requests"),
      inputTokens: g("input"),
      outputTokens: g("output"),
      errors: g("errors"),
      practice: g("practice"),
      estimatedCostUSD: costUSD(g("input"), g("output"), price),
      model,
      inputPer1M: price.inputPer1M,
      outputPer1M: price.outputPer1M,
    };
  }
  const input = Object.values(byFeature).reduce((s, f) => s + f.inputTokens, 0);
  const output = Object.values(byFeature).reduce(
    (s, f) => s + f.outputTokens,
    0,
  );
  return {
    day,
    limits: {
      perSessionDay: cfg.perSessionDay,
      globalDay: cfg.globalDay,
      total: cfg.total,
    },
    used: { today, total },
    remaining: {
      today: Math.max(0, cfg.globalDay - today),
      total: Math.max(0, cfg.total - total),
    },
    byFeature,
    tokens: { input, output },
    estimatedCostUSD: Object.values(byFeature).reduce(
      (s, f) => s + f.estimatedCostUSD,
      0,
    ),
    pricing: {
      model: cfg.model,
      inputPer1M: cfg.inputPer1M,
      outputPer1M: cfg.outputPer1M,
    },
    storage: store.kind,
  };
}
