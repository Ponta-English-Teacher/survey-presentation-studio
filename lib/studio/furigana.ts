/**
 * Furigana for Japanese narration.
 *
 * The narration text is never changed: readings are kept separately as
 * (word, reading) pairs in the order the words appear. Segments are rebuilt
 * from the text itself, so removing the annotations always gives back the
 * original text exactly. A set of readings is only accepted when every kanji
 * is covered and no word stops in the middle (持（も）っている is refused).
 */

export type Reading = [word: string, reading: string];
export interface Segment {
  t: string;
  r?: string;
}

const KANJI = /[\p{Script=Han}々]/u;
const HIRAGANA = /^[ぁ-ゖー]+$/;
export const hasKanji = (s: string) => KANJI.test(s);

const toHiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Inflections and auxiliaries that belong to the verb or adjective before them. */
const ENDING =
  /^(させ|られ|れ(?=[るたてまな])|ませんでした|ました|ません|ましょう|ます|てい(?=[るたまな])|でい(?=[るたまな])|て(?!も)|った|っ(?=[てた])|た(?!ち|め|だ|び)|なかった|ない|たい|る|い(?=[るたま]))/;

/**
 * A word that already has some okurigana (考え, 持っ, 示し) takes the rest of
 * its conjugation with it. Those characters are kana, so their reading is
 * themselves and nothing has to be guessed.
 */
function extend(word: string, reading: string, rest: string): Reading {
  if (!/[ぁ-ゖ]$/.test(word) || !hasKanji(word) || /[はをへがのにで]$/.test(word)) return [word, reading];
  let tail = "";
  for (let m = ENDING.exec(rest); m; m = ENDING.exec(rest.slice(tail.length))) tail += m[0];
  return [word + tail, reading + tail];
}

/** Hiragana that can start a new word or particle right after a word ending in kanji. */
const MAY_FOLLOW =
  /^([はがをにでとのへもやねよなだ]|から|か(?=[、。？も]|$|ど)|まで|たち|だけ|しか|ずつ|ぐらい|くらい|ほど|さん|ごと|です|する|して(?!い?る?$)|した|すれ|しま|しょ|し、|され|させ|でき|ら(?=[はがをにでとのも、。]))/;

/** True when the word stops in the middle of its okurigana. */
function stopsShort(word: string, rest: string): boolean {
  // Counters after a number (6人, 3件) are complete words whatever follows.
  if (!KANJI.test(word.slice(-1)) || /^[0-9０-９]*[人件]$/.test(word)) return false;
  if (/^[っゃゅょぁぃぅぇぉ](?!て)/.test(rest) || /^って(い|お|く|き|し)/.test(rest)) return true;
  // Only single-kanji stems are judged further: after a compound (調査, 学生) kana is normally a new word.
  return word.length === 1 && /^[ぁ-ゖ]/.test(rest) && !MAY_FOLLOW.test(rest);
}

export interface Annotated {
  segments: Segment[] | null;
  /** Why the readings cannot be used. */
  problem?: string;
}

/** Places each reading on the text. Returns no segments unless the annotation is complete and correct in form. */
export function annotate(text: string, readings: Reading[]): Annotated {
  const segments: Segment[] = [];
  let at = 0;
  for (const pair of readings) {
    if (!Array.isArray(pair) || typeof pair[0] !== "string" || typeof pair[1] !== "string") return { segments: null, problem: "A reading was malformed." };
    let [word, reading] = [pair[0], toHiragana(pair[1].trim())];
    if (!word || !hasKanji(word)) continue;
    const i = text.indexOf(word, at);
    if (i < 0) return { segments: null, problem: `"${word}" is not in the narration.` };
    [word, reading] = extend(word, reading, text.slice(i + word.length));
    if (!HIRAGANA.test(reading)) return { segments: null, problem: `The reading of "${word}" is not in hiragana.` };
    const tail = toHiragana(word.match(/[ぁ-ゖァ-ヶー]*$/)![0]);
    if (tail && !reading.endsWith(tail)) return { segments: null, problem: `The reading of "${word}" does not match its ending.` };
    if (stopsShort(word, text.slice(i + word.length))) return { segments: null, problem: `"${word}" does not include the whole word.` };
    if (i > at) segments.push({ t: text.slice(at, i) });
    segments.push({ t: word, r: reading });
    at = i + word.length;
  }
  if (at < text.length) segments.push({ t: text.slice(at) });
  const missed = segments.find((s) => !s.r && KANJI.test(s.t));
  if (missed) return { segments: null, problem: `No reading for "${missed.t.match(KANJI)![0]}".` };
  return { segments };
}

export const readingsOf = (segments: Segment[]): Reading[] => segments.filter((s) => s.r).map((s) => [s.t, s.r!]);

/** 持っている（もっている） — for copying and for exports without ruby. */
export function parenthetical(text: string, readings: Reading[] | null | undefined): string {
  const segments = readings ? annotate(text, readings).segments : null;
  return segments ? segments.map((s) => (s.r ? `${s.t}（${s.r}）` : s.t)).join("") : text;
}
