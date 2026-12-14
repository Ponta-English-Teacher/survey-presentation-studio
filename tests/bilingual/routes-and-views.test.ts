import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jaNarration, langOf, withLang } from "../../lib/studio/language";
import { narrationProblem } from "../../lib/studio/level";
import { pendingWork } from "../../lib/studio/pending";
import { dataset, makeDeck, translate } from "./helpers";

vi.mock("../../components/shell/SessionProvider", () => ({ useSession: () => ({ comparisonDisplays: {} }) }));
vi.mock("@/components/shell/SessionProvider", () => ({ useSession: () => ({ comparisonDisplays: {} }) }));

afterEach(() => vi.unstubAllEnvs());

const post = (body: unknown) => new NextRequest("http://localhost/api/translate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const body = () => pendingWork(dataset, withLang(makeDeck(), { slide: "both", narration: "ja", furigana: true }));

describe("/api/translate", () => {
  it("is free in practice mode and never calls out", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("CLASSROOM_ACCESS_CODE", "");
    const spy = vi.spyOn(globalThis, "fetch");
    const { POST } = await import("../../app/api/translate/route");
    const r = await POST(post(body()));
    expect(r.status).toBe(200);
    expect((await r.json()).source).toBe("mock");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("needs the class code, obeys the kill switch and rejects bad or oversized requests", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const { POST } = await import("../../app/api/translate/route");
    vi.stubEnv("CLASSROOM_ACCESS_CODE", "blue-sky");
    vi.stubEnv("SESSION_SECRET", "r".repeat(40));
    expect((await POST(post(body()))).status).toBe(401);
    vi.stubEnv("CLASSROOM_ACCESS_CODE", "");
    expect((await POST(post({ jaLevel: "B1" }))).status).toBe(400);
    expect((await POST(post({ ...body(), texts: ["x".repeat(301_000)] }))).status).toBeGreaterThanOrEqual(400);
    vi.stubEnv("AI_DISABLED", "1");
    expect((await POST(post(body()))).status).toBe(503);
  });
});

describe("English level check", () => {
  const slide = { title: "t", bullets: [], narration: "In the Yes group, 60.0% agreed. In the No group, 20.0% agreed.", groups: ["Yes", "No"] };
  it("refuses results exchanged between groups", () => {
    expect(narrationProblem(slide, "In the Yes group, 20.0% agreed. In the No group, 60.0% agreed.")).toMatch(/moved/);
    expect(narrationProblem(slide, "In the No group, 60.0% agreed. In the Yes group, 20.0% agreed.")).toMatch(/moved/);
    expect(narrationProblem(slide, "For the Yes group, 60.0% said yes. For the No group, 20.0% did.")).toBeNull();
  });
});

describe("slides and narration on screen", () => {
  it("shows the chosen slide language, with English slides as before", async () => {
    const { SlideView } = await import("../../components/studio/SlideView");
    const deck = (await translate(withLang(makeDeck(), { slide: "both" }))).deck;
    const html = (slide: "en" | "ja" | "both", i: number) =>
      renderToStaticMarkup(h(SlideView, { slide: deck.slides[i], index: i, count: 3, dataset, lang: { ...langOf(deck), slide } }));
    for (const i of [0, 1, 2]) {
      expect(html("en", i)).toBe(renderToStaticMarkup(h(SlideView, { slide: deck.slides[i], index: i, count: 3, dataset })));
      expect(html("ja", i)).toMatch(/調査|項目/);
      expect(html("both", i)).toContain(deck.slides[i].title.slice(0, 10));
    }
    expect(html("both", 1)).toContain("Yes / 項目");
    expect(html("ja", 1)).not.toContain("Trust and recommendation");
    expect(html("ja", 0)).toContain("2026年12月9日");
    // Same percentages drawn in every language.
    const pcts = (s: string) => [...s.matchAll(/width:([\d.]+)%/g)].map((m) => m[1]);
    expect(pcts(html("ja", 1))).toEqual(pcts(html("en", 1)));
    expect(pcts(html("both", 2))).toEqual(pcts(html("en", 2)));
  });

  it("shows ruby only when furigana is on, safely escaped", async () => {
    const { NarrationText } = await import("../../components/studio/NarrationText");
    const deck = (await translate(withLang(makeDeck(), { narration: "both", furigana: true }))).deck;
    const slide = deck.slides[1];
    const on = renderToStaticMarkup(h(NarrationText, { slide, lang: langOf(deck) }));
    const off = renderToStaticMarkup(h(NarrationText, { slide, lang: { ...langOf(deck), furigana: false } }));
    expect(on).toContain("<ruby>調査<rp>（</rp><rt>ちょうさ</rt>");
    expect(off).not.toContain("<ruby>");
    expect(off).toContain(jaNarration(langOf(deck), slide).entry!.text);
    expect(on).toContain("English");
    expect(on).toContain("日本語");
    const hostile = renderToStaticMarkup(h(NarrationText, { slide: { ...slide, narration: "<img src=x>" }, lang: langOf(deck) }));
    expect(hostile).not.toContain("<img");
  });
});
