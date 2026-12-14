import { describe, expect, it } from "vitest";
import { editSlide, normalizeDeck } from "../../lib/studio/deck";
import { exportProject, importProject, type ProjectState } from "../../lib/project";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";
import { deckGammaPrompt } from "../../lib/studio/gamma";
import { applyEnglishLevel, cachedEnglish, carryLang, editJaNarration, jaNarration, langOf, slideText, withLang, type Language } from "../../lib/studio/language";
import { applyTranslation, hasWork, missingJapanese, pendingWork, usesPlaceholders } from "../../lib/studio/pending";
import { showLabel } from "../../lib/studio/graphLabels";
import { runTranslate, validateTranslation, mockTranslation } from "../../lib/studio/translate";
import { createSingleFlight } from "../../lib/studio/singleFlight";
import { ctx, dataset, fakeAI, GROUP, makeDeck, translate } from "./helpers";

const LANGS: Language[] = ["en", "ja", "both"];
const JA = /[ぁ-ゖァ-ヶ\p{Script=Han}]/u;
/** The count and percentage cells of every data table in a prompt. */
const numbers = (prompt: string) => prompt.split("\n").filter((l) => /^ {4}.*\|/.test(l)).map((l) => l.split(" | ").slice(1).filter((c) => /^\d+(\.\d+)?%?$/.test(c.trim())).join(",")).filter(Boolean);

describe("language settings", () => {
  it("default to English and ask for nothing", () => {
    const deck = makeDeck();
    expect(langOf(deck)).toMatchObject({ slide: "en", narration: "en", furigana: false, jaLevel: "B1" });
    expect(hasWork(pendingWork(dataset, deck))).toBe(false);
  });

  for (const slide of LANGS)
    for (const narration of LANGS)
      it(`${slide} slides with ${narration} narration: one request at most, and the export follows both settings`, async () => {
        const start = withLang(makeDeck(), { slide, narration });
        const wantsAI = slide !== "en" || narration !== "en";
        expect(hasWork(pendingWork(dataset, start))).toBe(wantsAI);
        const ai = fakeAI();
        const deck = wantsAI ? (await translate(start, ai)).deck : start;
        expect(ai.calls).toHaveLength(wantsAI ? 1 : 0);
        expect(hasWork(pendingWork(dataset, deck))).toBe(false);
        expect(missingJapanese(dataset, deck)).toEqual([]);

        const { prompt } = deckGammaPrompt(dataset, deck, {});
        const content = prompt.split("--- SLIDE 2 ---")[1].split("Speaker notes")[0];
        const notes = prompt.split("--- SLIDE 2 ---")[1].split("Speaker notes (narration, not shown on the slide):\n")[1].split("--- SLIDE 3 ---")[0];
        expect(content.includes("Title: Trust and recommendation")).toBe(slide !== "ja");
        expect(content.includes(`Chart: `)).toBe(true);
        expect(JA.test(content)).toBe(slide !== "en");
        expect(notes.includes("In the Yes group, 60.0% trusted AI.")).toBe(narration !== "ja");
        expect(JA.test(notes)).toBe(narration !== "en");
        expect(notes.includes("English:\n") && notes.includes("日本語 (Japanese):\n")).toBe(narration === "both");
        // Graph values are the same whatever the language.
        expect(numbers(prompt)).toEqual(numbers(deckGammaPrompt(dataset, makeDeck(), {}).prompt));
        // The English source and the graph definitions are untouched.
        expect(deck.slides).toEqual(makeDeck().slides);
      });

  it("switching between made versions needs no AI", async () => {
    const deck = (await translate(withLang(makeDeck(), { slide: "both", narration: "both" }))).deck;
    for (const slide of LANGS)
      for (const narration of LANGS) expect(hasWork(pendingWork(dataset, withLang(deck, { slide, narration })))).toBe(false);
  });

  it("Japanese levels are separate versions that are each made once", async () => {
    const b1 = (await translate(withLang(makeDeck(), { narration: "ja" }))).deck;
    const c1 = withLang(b1, { jaLevel: "C1" });
    expect(pendingWork(dataset, c1)).toMatchObject({ jaLevel: "C1", narrations: [{ id: "a" }, { id: "b" }], texts: [] });
    const both = (await translate(c1)).deck;
    expect(hasWork(pendingWork(dataset, withLang(both, { jaLevel: "B1" })))).toBe(false);
    expect(hasWork(pendingWork(dataset, withLang(both, { jaLevel: "C1" })))).toBe(false);
  });

  it("changing the English level keeps Japanese current, and a made level is reused", async () => {
    let deck = (await translate(withLang(makeDeck(), { narration: "both" }))).deck;
    const rewritten = deck.slides.map((s) => (s.narration ? `${s.narration} Easy.` : ""));
    const a2 = applyEnglishLevel(deck, deck.slides, rewritten, "A2", []);
    expect(jaNarration(langOf(a2), a2.slides[1]).state).toBe("ok");
    expect(hasWork(pendingWork(dataset, a2))).toBe(false);
    const b1 = applyEnglishLevel(a2, a2.slides, a2.slides.map((s) => (s.narration ? `${s.narration} More.` : "")), "C1", []);
    expect(cachedEnglish(b1, "A2")!.slides[1].narration).toBe(rewritten[1]);
    expect(cachedEnglish(b1, "B2")).toBeNull();
    // An edited narration is not replaced from the cache.
    expect(cachedEnglish(editSlide(b1, 1, { narration: "My own words." }), "A2")).toBeNull();
    // A slide edited while the answer was on its way is left alone.
    deck = editSlide(deck, 1, { narration: "Typed while waiting." });
    expect(applyEnglishLevel(deck, a2.slides, rewritten, "A2", []).slides[1].narration).toBe("Typed while waiting.");
  });

  it("editing English or Japanese makes only that part out of date", async () => {
    const deck = (await translate(withLang(makeDeck(), { slide: "both", narration: "ja", furigana: true }))).deck;
    const english = editSlide(deck, 1, { title: "A new title", narration: "Only 60.0% said so." });
    const work = pendingWork(dataset, english);
    expect(work.texts).toEqual(["A new title"]);
    expect(work.narrations.map((n) => n.id)).toEqual(["b"]);
    expect(missingJapanese(dataset, english)).toContain("slide 2 narration (out of date)");

    const edited = editJaNarration(deck, deck.slides[1], "私の考えです。");
    expect(jaNarration(langOf(edited), edited.slides[1]).entry).toMatchObject({ text: "私の考えです。", readings: null });
    expect(pendingWork(dataset, edited)).toMatchObject({ narrations: [], annotate: [{ id: "b", text: "私の考えです。" }], texts: [], furigana: true });
    expect(pendingWork(dataset, editJaNarration(edited, edited.slides[1], "")).narrations.map((n) => n.id)).toEqual(["b"]);
    // Furigana off: nothing to ask for.
    expect(hasWork(pendingWork(dataset, withLang(edited, { furigana: false })))).toBe(false);
  });

  it("narration stays optional", async () => {
    const none = makeDeck();
    none.slides = none.slides.map((s) => ({ ...s, narration: "" }));
    const deck = (await translate(withLang(none, { narration: "ja" }))).deck;
    expect(deck.slides.every((s) => !s.narration)).toBe(true);
    expect(missingJapanese(dataset, withLang(none, { narration: "both" }))).toEqual([]);
    expect(deckGammaPrompt(dataset, withLang(none, { narration: "both" }), {}).missingNarration).toEqual([1, 2, 3]);
  });

  it("keeps a student's own Japanese for a slide with no English", () => {
    const base = withLang(makeDeck(), { narration: "ja" });
    const own = editJaNarration(base, base.slides[2], "ご清聴ありがとうございました。");
    expect(jaNarration(langOf(own), own.slides[2]).state).toBe("ok");
    expect(deckGammaPrompt(dataset, own, {}).prompt).toContain("ご清聴ありがとうございました。");
  });

  it("shows English while Japanese is missing, and will not export it as complete", () => {
    const deck = withLang(makeDeck(), { slide: "ja" });
    expect(slideText(langOf(deck), "Trust and recommendation")).toEqual({ en: "Trust and recommendation", ja: null });
    expect(showLabel(langOf(deck), GROUP)).toBe(GROUP);
    expect(missingJapanese(dataset, deck).length).toBeGreaterThan(0);
  });
});

describe("translations are checked before they are used", () => {
  const start = () => withLang(makeDeck(), { slide: "both", narration: "ja" });

  it("refuses percentages exchanged between two groups, and keeps the rest", async () => {
    const ai = fakeAI((a) => {
      // Slide b's narration: give each group the other group's percentage.
      const s = a.narrations[1].sentences;
      s[0].ja = "⟦1⟧のグループでは⟦3⟧でした。";
    });
    const { deck, problems } = await translate(start(), ai);
    expect(problems.map((p) => p.what).join()).toContain("In the Yes group");
    expect(jaNarration(langOf(deck), deck.slides[1]).state).toBe("missing");
    expect(jaNarration(langOf(deck), deck.slides[0]).state).toBe("ok");
  });

  it("refuses reordered, invented or missing numbers in slide text", async () => {
    for (const bad of [
      (ja: string) => ja.replace(/⟦1⟧(.*)⟦2⟧/, "⟦2⟧$1⟦1⟧"),
      (ja: string) => ja.replace(/⟦\d+⟧/, ""),
      (ja: string) => `${ja}さらに99人です。`,
    ]) {
      const ai = fakeAI((a) => a.texts.forEach((t: any) => t.ja.includes("⟦2⟧") && (t.ja = bad(t.ja))));
      const { deck, problems } = await translate(start(), ai);
      expect(problems).toHaveLength(2);
      expect(Object.keys(langOf(deck).text).some((k) => k.startsWith("Yes (n = 20)"))).toBe(false);
    }
  });

  it("fills in each group's own numbers", async () => {
    const { deck } = await translate(start());
    const ja = Object.entries(langOf(deck).text).find(([en]) => en.startsWith("No (n = 10)"))![1];
    expect(ja).toContain("（n = 10）");
    expect(ja).toContain("10人中2人（20.0%）");
    expect(ja).not.toContain("60.0");
  });

  it("refuses new causal claims, lost caution, missing sentences and untranslated text", async () => {
    for (const change of [
      (a: any) => (a.narrations[1].sentences[2].ja = "これが原因で、関係があるかもしれません。"),
      (a: any) => (a.narrations[1].sentences[2].ja = "関係があります。"),
      (a: any) => a.narrations[1].sentences.pop(),
      (a: any) => (a.narrations[1].sentences[2].ja = "This may be related."),
    ]) {
      const { deck, problems } = await translate(start(), fakeAI(change));
      expect(problems).toHaveLength(1);
      expect(jaNarration(langOf(deck), deck.slides[1]).state).toBe("missing");
    }
  });

  it("reports an incomplete answer instead of accepting it", async () => {
    const { problems, deck } = await translate(start(), fakeAI((a) => ((a.texts = []), (a.labels = []))));
    expect(problems.length).toBeGreaterThan(3);
    expect(langOf(deck).text).toEqual({});
  });

  it("refuses two different answers translated to the same label", async () => {
    const { deck, problems } = await translate(start(), fakeAI((a) => a.labels.forEach((l: any) => (l.ja = `同じ${(l.ja.match(/[\d〜]+$/) ?? [""])[0]}`))));
    expect(problems.some((p) => p.reason.includes("same Japanese"))).toBe(true);
    const lang = langOf(deck);
    expect(lang.labels.Yes).toBeUndefined();
    expect(lang.labels.No).toBeUndefined();
  });

  it("a failed request changes nothing", async () => {
    const deck = start();
    const before = structuredClone(deck);
    await expect(runTranslate(pendingWork(dataset, deck), ctx(() => ({ chat: { completions: { create: async () => { throw new Error("boom"); } } } })))).rejects.toThrow("boom");
    expect(deck).toEqual(before);
  });

  it("practice mode gives marked placeholders that are offered again", () => {
    const deck = withLang(makeDeck(), { slide: "both", narration: "both", furigana: true });
    const req = pendingWork(dataset, deck);
    const result = validateTranslation(mockTranslation(req), req, "mock");
    expect(result.problems).toEqual([]);
    const made = applyTranslation(dataset, deck, result).deck;
    expect(usesPlaceholders(made)).toBe(true);
    expect(hasWork(pendingWork(dataset, made))).toBe(true);
    expect(deckGammaPrompt(dataset, made, {}).prompt).toContain("【練習（れんしゅう）】");
  });
});

describe("saving and reopening", () => {
  const state = (presentation: any): ProjectState => ({
    base: { headers: ["a"], rows: [] } as any, fileName: "s.csv", overrides: {}, researchContext: DEFAULT_RESEARCH_CONTEXT,
    advice: null, narrations: {}, chosenComparisons: [], savedComparisons: [], comparisonDisplays: {}, presentation,
  });

  it("keeps every language version and setting", async () => {
    const deck = (await translate(withLang(makeDeck(), { slide: "both", narration: "both", furigana: true, jaLevel: "B2" }))).deck;
    const opened = importProject(exportProject(state(deck))).presentation!;
    expect(opened.lang).toEqual(deck.lang);
    expect(hasWork(pendingWork(dataset, opened))).toBe(false);
  });

  it("opens older projects as English only", () => {
    const opened = importProject(exportProject(state(makeDeck()))).presentation!;
    expect(opened.lang).toBeUndefined();
    expect(opened).toEqual(makeDeck());
  });

  it("drops damaged language data safely", () => {
    const d = normalizeDeck({ ...makeDeck(), lang: { slide: "xx", text: { a: 1 }, narrationJa: { b: { B1: { src: "", text: "調査です。", readings: [["調査", "<b>"]] }, Z9: {} } } } })!;
    expect(d.lang).toMatchObject({ slide: "en", text: {}, narrationJa: { b: { B1: { readings: null } } } });
  });

  it("rebuilt slides reuse translations", async () => {
    const deck = (await translate(withLang(makeDeck(), { slide: "ja" }))).deck;
    expect(hasWork(pendingWork(dataset, carryLang(deck, makeDeck())))).toBe(false);
  });
});

describe("repeated clicks", () => {
  it("run one request at a time", async () => {
    const once = createSingleFlight();
    let runs = 0;
    let release = () => {};
    const task = () => new Promise<void>((r) => ((runs += 1), (release = r)));
    const first = once(task);
    expect(await once(task)).toBe(false);
    release();
    expect(await first).toBe(true);
    expect(runs).toBe(1);
  });
});
