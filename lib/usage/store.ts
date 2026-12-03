/**
 * Counter storage for AI usage limits.
 *
 * Global limits must hold across all Vercel server instances, so production
 * uses a shared Redis store (Upstash, via its REST API — plain fetch, no extra
 * package). The in-memory store is for local development and tests only.
 *
 * Environment variables (either pair; the Vercel Marketplace Upstash/KV
 * integration sets the KV_* names automatically):
 *   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 *   KV_REST_API_URL        + KV_REST_API_TOKEN
 */

export interface UsageStore {
  readonly kind: "redis" | "memory";
  /** Adds `by` and returns the new value. `ttlSeconds` sets an expiry when the key is new. */
  incr(key: string, by?: number, ttlSeconds?: number): Promise<number>;
  get(key: string): Promise<number>;
  hincr(key: string, fields: Record<string, number>): Promise<void>;
  hgetall(key: string): Promise<Record<string, number>>;
}

// ── In memory (one server process only) ──────────────────────────────────────

export class MemoryStore implements UsageStore {
  readonly kind = "memory" as const;
  private values = new Map<string, { value: number; expires?: number }>();
  private hashes = new Map<string, Record<string, number>>();
  constructor(private now: () => number = Date.now) {}

  private live(key: string) {
    const e = this.values.get(key);
    if (e?.expires !== undefined && e.expires <= this.now()) {
      this.values.delete(key);
      return undefined;
    }
    return e;
  }
  async incr(key: string, by = 1, ttlSeconds?: number) {
    const e = this.live(key);
    const value = (e?.value ?? 0) + by;
    this.values.set(key, { value, expires: e ? e.expires : ttlSeconds ? this.now() + ttlSeconds * 1000 : undefined });
    return value;
  }
  async get(key: string) {
    return this.live(key)?.value ?? 0;
  }
  async hincr(key: string, fields: Record<string, number>) {
    const h = this.hashes.get(key) ?? {};
    for (const [f, by] of Object.entries(fields)) h[f] = (h[f] ?? 0) + by;
    this.hashes.set(key, h);
  }
  async hgetall(key: string) {
    return { ...(this.hashes.get(key) ?? {}) };
  }
}

// ── Upstash Redis (REST) ──────────────────────────────────────────────────────

type Fetch = typeof fetch;

export class RedisRestStore implements UsageStore {
  readonly kind = "redis" as const;
  constructor(private url: string, private token: string, private fetchFn: Fetch = fetch) {}

  private async pipeline(commands: (string | number)[][]): Promise<unknown[]> {
    const res = await this.fetchFn(`${this.url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Usage store error (${res.status})`);
    const data = (await res.json()) as { result?: unknown; error?: string }[];
    const failed = data.find((d) => d.error);
    if (failed) throw new Error(`Usage store error: ${failed.error}`);
    return data.map((d) => d.result);
  }

  async incr(key: string, by = 1, ttlSeconds?: number) {
    const cmds: (string | number)[][] = [["INCRBY", key, by]];
    if (ttlSeconds) cmds.push(["EXPIRE", key, ttlSeconds, "NX"]);
    const [value] = await this.pipeline(cmds);
    return Number(value);
  }
  async get(key: string) {
    const [value] = await this.pipeline([["GET", key]]);
    return Number(value ?? 0);
  }
  async hincr(key: string, fields: Record<string, number>) {
    const cmds = Object.entries(fields)
      .filter(([, by]) => by !== 0)
      .map(([f, by]) => ["HINCRBY", key, f, by]);
    if (cmds.length) await this.pipeline(cmds);
  }
  async hgetall(key: string) {
    const [flat] = (await this.pipeline([["HGETALL", key]])) as [string[] | null];
    const out: Record<string, number> = {};
    for (let i = 0; flat && i < flat.length; i += 2) out[flat[i]] = Number(flat[i + 1]);
    return out;
  }
}

// ── Choosing a store ──────────────────────────────────────────────────────────

export type Env = Record<string, string | undefined>;

// One in-memory store per server process, shared by all routes (in development
// Next.js loads each route as a separate module, so a module variable is not enough).
const shared = globalThis as { __spsUsageMemory?: MemoryStore };

export function usageStoreFor(env: Env): UsageStore {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (url && token) return new RedisRestStore(url, token);
  shared.__spsUsageMemory ??= new MemoryStore();
  return shared.__spsUsageMemory;
}
