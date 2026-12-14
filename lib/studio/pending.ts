/**
 * What still needs the AI for the chosen languages, and merging the answer
 * into the deck. Anything already translated is never asked for again.
 */
import type { SurveyDataset } from "../engine";
import type { Deck } from "./deck";
import { ambiguousLabels, deckLabels, fixedLabel, labelJa } from "./graphLabels";
import { jaNarration, langOf, PRACTICE_MARK, slideStrings, withLang, type LangData } from "./language";
import type { TranslateRequest, TranslateResult } from "./translate";

const have = (ja: string | null | undefined) => !!ja && !ja.includes(PRACTICE_MARK);

export function pendingWork(dataset: SurveyDataset, deck: Deck): TranslateRequest {
  const lang = langOf(deck);
  const req: TranslateRequest = { jaLevel: lang.jaLevel, furigana: false, texts: [], labels: [], groups: [], narrations: [], annotate: [] };
  const speaks = lang.narration !== "en";
  if (lang.slide !== "en") {
    req.texts = [...new Set(deck.slides.flatMap(slideStrings))].filter((en) => !have(lang.text[en]));
    req.labels = deckLabels(dataset, deck).all.filter((l) => !have(labelJa(lang, l)));
  }
  if (!speaks) return req;
  deck.slides.forEach((slide) => {
    const { state, entry } = jaNarration(lang, slide);
    const placeholder = !!entry?.text.includes(PRACTICE_MARK);
    if (slide.narration.trim() && (state === "missing" || state === "outdated" || (state === "ok" && placeholder)))
      req.narrations.push({ id: slide.id, text: slide.narration.trim() });
    else if (lang.furigana && state === "ok" && entry && !entry.readings) req.annotate.push({ id: slide.id, text: entry.text });
  });
  req.furigana = lang.furigana && (req.narrations.length > 0 || req.annotate.length > 0);
  if (req.narrations.length) {
    // Group names, so the narration can keep each number with its own group.
    req.groups = deckLabels(dataset, deck).groups.filter((g) => /\p{L}/u.test(g)).map((en) => ({ en, ja: have(labelJa(lang, en)) ? labelJa(lang, en)! : "" }));
    for (const g of req.groups) if (!g.ja && !req.labels.includes(g.en) && !fixedLabel(g.en)) req.labels.push(g.en);
  }
  return req;
}

export const hasWork = (r: TranslateRequest) => r.texts.length + r.labels.length + r.narrations.length + r.annotate.length > 0;

export interface Applied {
  deck: Deck;
  problems: TranslateResult["problems"];
}

/** Adds a translation answer to the deck as it is now (the student may have kept editing meanwhile). */
export function applyTranslation(dataset: SurveyDataset, deck: Deck, result: TranslateResult): Applied {
  const lang = langOf(deck);
  const problems = [...result.problems];
  const next: Partial<LangData> = {
    text: { ...lang.text, ...Object.fromEntries(result.texts.map((t) => [t.en, t.ja])) },
    labels: { ...lang.labels, ...Object.fromEntries(result.labels.map((t) => [t.en, t.ja])) },
    narrationJa: { ...lang.narrationJa },
  };
  for (const label of ambiguousLabels(dataset, deck, { ...lang, ...next })) {
    if (result.labels.some((l) => l.en === label)) {
      delete next.labels![label];
      problems.push({ what: `Graph label "${label}"`, reason: "Two different labels in one graph got the same Japanese." });
    }
  }
  for (const n of result.narrations) {
    next.narrationJa![n.id] = { ...next.narrationJa![n.id], [result.jaLevel]: { src: n.src, text: n.text, readings: n.readings } };
  }
  for (const a of result.annotations) {
    const entry = next.narrationJa![a.id]?.[result.jaLevel];
    // Only when the text is still exactly what was annotated.
    if (entry && entry.text === a.text) next.narrationJa![a.id] = { ...next.narrationJa![a.id], [result.jaLevel]: { ...entry, readings: a.readings } };
  }
  return { deck: withLang(deck, next), problems };
}

/** Japanese still missing for an export in the chosen languages (empty: complete). */
export function missingJapanese(dataset: SurveyDataset, deck: Deck): string[] {
  const lang = langOf(deck);
  const out: string[] = [];
  deck.slides.forEach((slide, i) => {
    if (lang.slide !== "en" && slideStrings(slide).some((en) => !lang.text[en])) out.push(`slide ${i + 1} text`);
    if (lang.narration !== "en") {
      const { state } = jaNarration(lang, slide);
      if (state === "missing" || state === "outdated") out.push(`slide ${i + 1} narration${state === "outdated" ? " (out of date)" : ""}`);
      else if (state === "ok" && lang.furigana && !jaNarration(lang, slide).entry!.readings) out.push(`slide ${i + 1} furigana`);
    }
  });
  if (lang.slide !== "en") {
    const labels = deckLabels(dataset, deck).all.filter((l) => !labelJa(lang, l));
    if (labels.length) out.push(`${labels.length} graph label${labels.length > 1 ? "s" : ""}`);
  }
  return out;
}

export function usesPlaceholders(deck: Deck): boolean {
  const l = langOf(deck);
  return [...Object.values(l.text), ...Object.values(l.labels), ...Object.values(l.narrationJa).flatMap((x) => Object.values(x).map((e) => e!.text))].some((t) => t.includes(PRACTICE_MARK));
}
