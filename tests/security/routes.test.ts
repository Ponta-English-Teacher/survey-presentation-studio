import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSessionToken, SESSION_COOKIE } from "../../lib/security/session";

const SECRET = "r".repeat(40);

beforeEach(() => {
  vi.stubEnv("CLASSROOM_ACCESS_CODE", "blue-sky");
  vi.stubEnv("TEACHER_ACCESS_CODE", "teacher-only");
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("OPENAI_API_KEY", "");
});
afterEach(() => vi.unstubAllEnvs());

function post(url: string, body: unknown, ip = "10.0.0.1", cookie?: string) {
  return new NextRequest(`http://localhost${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

describe("access code endpoint", () => {
  it("sets an HttpOnly, SameSite session cookie only for the right code", async () => {
    const { POST } = await import("../../app/api/access/route");
    expect((await POST(post("/api/access", { code: "wrong" }, "10.0.0.2"))).status).toBe(401);
    const ok = await POST(post("/api/access", { code: "Blue-Sky" }, "10.0.0.2"));
    expect(ok.status).toBe(200);
    const set = ok.headers.get("set-cookie") ?? "";
    expect(set).toContain(`${SESSION_COOKIE}=`);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=lax/i);
  });

  it("the student code never grants teacher access", async () => {
    const { POST } = await import("../../app/api/access/route");
    expect((await POST(post("/api/access", { code: "blue-sky", role: "teacher" }, "10.0.0.3"))).status).toBe(401);
    expect((await POST(post("/api/access", { code: "teacher-only", role: "teacher" }, "10.0.0.3"))).status).toBe(200);
  });

  it("throttles repeated wrong guesses", async () => {
    const { POST } = await import("../../app/api/access/route");
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await POST(post("/api/access", { code: `guess-${i}` }, "10.9.9.9"))).status;
    expect(last).toBe(429);
    // Even the right code is refused while throttled.
    expect((await POST(post("/api/access", { code: "Blue-Sky" }, "10.9.9.9"))).status).toBe(429);
  });

  it("a whole class can sign in from one shared university IP address", async () => {
    const { POST } = await import("../../app/api/access/route");
    for (let i = 0; i < 60; i++) expect((await POST(post("/api/access", { code: "Blue-Sky" }, "10.7.7.7"))).status).toBe(200);
    // A few typos among them do not block anyone.
    for (let i = 0; i < 5; i++) expect((await POST(post("/api/access", { code: "blue sky?" }, "10.7.7.7"))).status).toBe(401);
    expect((await POST(post("/api/access", { code: "Blue-Sky" }, "10.7.7.7"))).status).toBe(200);
  });
});

describe("teacher usage endpoint", () => {
  it("is for teachers only", async () => {
    const { GET } = await import("../../app/api/usage/route");
    const as = (role?: "student" | "teacher") =>
      new NextRequest("http://localhost/api/usage", {
        headers: role ? { cookie: `${SESSION_COOKIE}=${encodeURIComponent(createSessionToken(role, process.env)!.token)}` } : {},
      });
    expect((await GET(as())).status).toBe(401);
    expect((await GET(as("student"))).status).toBe(401);
    const r = await GET(as("teacher"));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toMatchObject({ mode: "practice", limits: { perSessionDay: 30, globalDay: 300, total: 2000 } });
    expect(Object.keys(body.byFeature)).toEqual(expect.arrayContaining(["advice", "narration", "level", "express"]));
  });
});

describe("AI endpoints require access", () => {
  it("presentation coach and express refuse requests without a session", async () => {
    const coach = await import("../../app/api/advice/route");
    const express = await import("../../app/api/express-comment/route");
    expect((await coach.POST(post("/api/advice", {}))).status).toBe(401);
    expect((await express.POST(post("/api/express-comment", { text: "x", slideTitle: "t", facts: [] }))).status).toBe(401);
    const narration = await import("../../app/api/narration-feedback/route");
    expect((await narration.POST(post("/api/narration-feedback", {}))).status).toBe(401);
    const level = await import("../../app/api/narration-level/route");
    expect((await level.POST(post("/api/narration-level", {}))).status).toBe(401);
  });
});

describe("legacy endpoints", () => {
  it("are retired and can never make a paid call — even with an API key configured", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test-not-real");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    for (const name of ["build-blueprint", "generate-presentation-plan", "interpret-finding", "review-presentation", "generate-speaker-notes"]) {
      const mod = await import(`../../app/api/${name}/route`);
      const r: Response = await mod.POST(post(`/api/${name}`, {}));
      expect(r.status).toBe(410);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("no AI request when a page opens", () => {
  const LIVE_AI = /\/api\/(advice|express-comment|narration-feedback|narration-level)/;
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
    });
  }
  /** Bodies of every useEffect(...) call, found by bracket matching. */
  function effects(src: string): string[] {
    const out: string[] = [];
    let i = src.indexOf("useEffect(");
    while (i >= 0) {
      let depth = 0;
      let j = i + "useEffect".length;
      do {
        if (src[j] === "(") depth++;
        else if (src[j] === ")") depth--;
        j++;
      } while (depth > 0 && j < src.length);
      out.push(src.slice(i, j));
      i = src.indexOf("useEffect(", j);
    }
    return out;
  }

  it("live AI endpoints are only called from button handlers, never from effects", () => {
    const all = [...files("app"), ...files("components")];
    const callers = all.filter((f) => LIVE_AI.test(readFileSync(f, "utf8")));
    expect(callers.sort()).toEqual(["app/(session)/coach/page.tsx", "app/(session)/studio/page.tsx", "components/advice/NarrationPanel.tsx", "components/studio/TimingPanel.tsx"]);
    for (const f of all) for (const e of effects(readFileSync(f, "utf8"))) expect(e).not.toMatch(LIVE_AI);
    for (const f of callers) for (const e of effects(readFileSync(f, "utf8"))) expect(e).not.toContain("fetch(");
  });
});
