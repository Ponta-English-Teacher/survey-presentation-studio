/**
 * Presentation Studio: slide language and narration language.
 *
 * English stays the source: slides, numbers, graphs and English narration are
 * never changed by a language setting. Japanese text is stored beside it,
 * keyed by the English it was made from, so editing the English makes exactly
 * that translation out of date and nothing is translated twice.
 *
 * Pure functions only (no network, no AI).
 */
import type { Deck, Level, Slide } from "./deck";
import { annotate, type Reading } from "./furigana";

export type Language = "en" | "ja" | "both";
export const LANGUAGES: Record<Language, string> = { en: "English", ja: "Japanese", both: "Bilingual" };

export const JA_LEVELS: Record<Level, string> = {
  A2: "A2 — Basic Japanese",
  B1: "B1 — Intermediate Japanese",
  B2: "B2 — Upper-intermediate Japanese",
  C1: "C1 — Advanced Japanese",
};

/** Marks placeholder text made in practice mode (no AI). It is always offered for preparing again. */
export const PRACTICE_MARK = "【練習】";

export interface JaNarration {
  /** The English narration it was made from ("" when the student wrote the Japanese). */
  src: string;
  text: string;
  /** Furigana readings, or null when there are none for this exact text. */
  readings: Reading[] | null;
}

export interface LangData {
  slide: Language;
  narration: Language;
  jaLevel: Level;
  furigana: boolean;
  /** English slide text → Japanese. */
  text: Record<string, string>;
  /** English graph label (question, answer, group) → Japanese. */
  labels: Record<string, string>;
  /** Japanese narration, by slide and level. */
  narrationJa: Record<string, Partial<Record<Level, JaNarration>>>;
  /** English narration already made for each level, by slide (to switch back without the AI). */
  enVersions: Record<string, Partial<Record<Level | "original", string>>>;
}

export const defaultLang = (): LangData => ({ slide: "en", narration: "en", jaLevel: "B1", furigana: false, text: {}, labels: {}, narrationJa: {}, enVersions: {} });

export const langOf = (deck: Deck): LangData => deck.lang ?? defaultLang();
export const usesJapanese = (l: LangData) => l.slide !== "en" || l.narration !== "en";

export function withLang(deck: Deck, patch: Partial<LangData>, now = new Date()): Deck {
  return { ...deck, lang: { ...langOf(deck), ...patch }, updatedAt: now.toISOString() };
}

// ── Japanese narration ───────────────────────────────────────────────────────

/** English wordings of a slide's narration that say the same thing (level rewrites). */
function family(lang: LangData, slide: Slide): Set<string> {
  const current = slide.narration.trim();
  const versions = Object.values(lang.enVersions[slide.id] ?? {}).map((t) => t!.trim());
  return new Set(versions.includes(current) ? [current, ...versions] : [current]);
}

export interface JaStatus {
  /** "none": no narration at all (narration is optional). */
  state: "none" | "missing" | "outdated" | "ok";
  entry: JaNarration | null;
}

export function jaNarration(lang: LangData, slide: Slide, level: Level = lang.jaLevel): JaStatus {
  const entry = lang.narrationJa[slide.id]?.[level] ?? null;
  if (!entry) return { state: slide.narration.trim() ? "missing" : "none", entry };
  return { state: family(lang, slide).has(entry.src.trim()) ? "ok" : "outdated", entry };
}

/** The student edits the Japanese: their text is kept and old readings are dropped. */
export function editJaNarration(deck: Deck, slide: Slide, text: string): Deck {
  const lang = langOf(deck);
  const old = lang.narrationJa[slide.id]?.[lang.jaLevel];
  const levels = { ...lang.narrationJa[slide.id] };
  // Cleared: it counts as not made, so it can be prepared again.
  if (!text) delete levels[lang.jaLevel];
  else levels[lang.jaLevel] = { src: slide.narration.trim(), text, readings: old && old.text === text ? old.readings : null };
  return withLang(deck, { narrationJa: { ...lang.narrationJa, [slide.id]: levels } });
}

/** Edits the Japanese for one piece of slide text (title, bullet, subtitle). */
export function editJaText(deck: Deck, en: string, ja: string): Deck {
  const text = { ...langOf(deck).text };
  if (ja) text[en.trim()] = ja;
  else delete text[en.trim()];
  return withLang(deck, { text });
}

export const jaText = (lang: LangData, en: string): string | null => lang.text[en.trim()] ?? null;

// ── English narration levels ─────────────────────────────────────────────────

const narrated = (deck: Deck) => deck.slides.filter((s) => s.narration.trim());

/** The deck at a level that was already made for every narration, or null when the AI is needed. */
export function cachedEnglish(deck: Deck, level: Level): Deck | null {
  const lang = langOf(deck);
  const ready = narrated(deck).every((s) => {
    const v = lang.enVersions[s.id];
    // A narration the student has edited since is not in its own versions.
    return !!v?.[level] && Object.values(v).includes(s.narration);
  });
  if (!ready || !narrated(deck).length) return null;
  return { ...deck, level, slides: deck.slides.map((s) => (s.narration.trim() ? { ...s, narration: lang.enVersions[s.id]![level]! } : s)) };
}

/**
 * Applies new level narrations to the deck as it is now (slides edited while
 * waiting are left alone) and remembers both wordings.
 */
export function applyEnglishLevel(deck: Deck, sent: Slide[], narrations: string[], level: Level, kept: number[], now = new Date()): Deck {
  const enVersions = { ...langOf(deck).enVersions };
  const slides = deck.slides.map((s) => {
    const i = sent.findIndex((x) => x.id === s.id);
    if (i < 0 || !s.narration.trim() || s.narration !== sent[i].narration || kept.includes(i)) return s;
    const old = enVersions[s.id];
    const base: Partial<Record<Level | "original", string>> = old && Object.values(old).includes(s.narration) ? { ...old } : { original: s.narration };
    if (deck.level && !base[deck.level]) base[deck.level] = s.narration;
    enVersions[s.id] = { ...base, [level]: narrations[i] };
    return { ...s, narration: narrations[i] };
  });
  return withLang({ ...deck, level, slides }, { enVersions }, now);
}

/**
 * Applies narrations fitted to a target length. They are new narrations, not
 * rewordings, so each fitted slide starts a new set of level versions (the
 * old Japanese becomes out of date). Slides edited while waiting, and slides
 * whose fitted narration was not used, are left alone.
 */
export function applyFittedNarration(deck: Deck, sent: Slide[], narrations: string[], level: Level, kept: number[], now = new Date()): Deck {
  const enVersions = { ...langOf(deck).enVersions };
  const slides = deck.slides.map((s) => {
    const i = sent.findIndex((x) => x.id === s.id);
    if (i < 0 || s.narration !== sent[i].narration || kept.includes(i) || !narrations[i]?.trim()) return s;
    enVersions[s.id] = { [level]: narrations[i] };
    return { ...s, narration: narrations[i] };
  });
  return withLang({ ...deck, level, slides }, { enVersions }, now);
}

// ── What is shown ────────────────────────────────────────────────────────────

/** One piece of slide text in the chosen slide language: one or two lines. */
export function slideText(lang: LangData, en: string): { en: string | null; ja: string | null } {
  const source = en.trim();
  if (!source || lang.slide === "en") return { en: source, ja: null };
  const ja = jaText(lang, source);
  if (lang.slide === "ja") return ja ? { en: null, ja } : { en: source, ja: null };
  return { en: source, ja };
}

/** Presenter date: Japanese format when it is a recognisable date, otherwise unchanged. */
export function jaDate(text: string): string {
  const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const m = text.trim().match(/^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/) ?? null;
  const m2 = text.trim().match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  const [day, month, year] = m ? [m[1], m[2], m[3]] : m2 ? [m2[2], m2[1], m2[3]] : ["", "", ""];
  const i = months.findIndex((x) => month && x.startsWith(month.toLowerCase().slice(0, 3)));
  return i >= 0 ? `${year}年${i + 1}月${day}日` : text;
}

/** The slide texts that need Japanese. */
export function slideStrings(slide: Slide): string[] {
  const out = [slide.title, ...(slide.layout === "title" ? [slide.subtitle ?? ""] : slide.bullets)];
  return out.map((s) => s.trim()).filter((s) => /\p{L}/u.test(s));
}

// ── Saved data ───────────────────────────────────────────────────────────────

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const isLevel = (v: unknown): v is Level => v === "A2" || v === "B1" || v === "B2" || v === "C1";
const language = (v: unknown): Language => (v === "ja" || v === "both" ? v : "en");
const MAX_ENTRIES = 2000;
const MAX_TEXT = 6000;

function strings(x: unknown): Record<string, string> {
  if (!isObject(x)) return {};
  return Object.fromEntries(
    Object.entries(x)
      .filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "__proto__")
      .slice(0, MAX_ENTRIES)
      .map(([k, v]) => [k, v.slice(0, MAX_TEXT)]),
  );
}

function narrationEntry(x: unknown): JaNarration | null {
  if (!isObject(x) || typeof x.text !== "string" || typeof x.src !== "string") return null;
  const text = x.text.slice(0, MAX_TEXT);
  // Readings from a file are checked again, so a damaged file cannot show wrong annotations.
  const readings = Array.isArray(x.readings) && annotate(text, x.readings as Reading[]).segments ? (x.readings as Reading[]) : null;
  return { src: x.src.slice(0, MAX_TEXT), text, readings };
}

/** Saved language settings made safe to use. */
export function normalizeLang(raw: unknown): LangData {
  const d = isObject(raw) ? raw : {};
  const narrationJa: LangData["narrationJa"] = {};
  for (const [id, levels] of Object.entries(isObject(d.narrationJa) ? d.narrationJa : {}).slice(0, 200)) {
    if (!isObject(levels) || id === "__proto__") continue;
    for (const [level, value] of Object.entries(levels)) {
      const entry = isLevel(level) ? narrationEntry(value) : null;
      if (entry) (narrationJa[id] ??= {})[level as Level] = entry;
    }
  }
  const enVersions: LangData["enVersions"] = {};
  for (const [id, v] of Object.entries(isObject(d.enVersions) ? d.enVersions : {}).slice(0, 200)) {
    const kept = Object.fromEntries(Object.entries(strings(v)).filter(([k]) => isLevel(k) || k === "original"));
    if (id !== "__proto__" && Object.keys(kept).length) enVersions[id] = kept;
  }
  return {
    slide: language(d.slide),
    narration: language(d.narration),
    jaLevel: isLevel(d.jaLevel) ? d.jaLevel : "B1",
    furigana: d.furigana === true,
    text: strings(d.text),
    labels: strings(d.labels),
    narrationJa,
    enVersions,
  };
}

/** Rebuilt slides keep the language settings and the reusable translations. */
export function carryLang(from: Deck | null, to: Deck): Deck {
  return from?.lang ? { ...to, lang: { ...from.lang, narrationJa: {}, enVersions: {} } } : to;
}
