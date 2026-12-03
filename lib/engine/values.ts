import type { SelectionDelimiter } from "./types";

// ── Missing values ────────────────────────────────────────────────────────────

/** Only blanks and explicit "not available" markers count as missing. "None" is a real answer. */
// "Not applicable" (e.g. someone who never uses AI) is treated like no answer, so percentages use the people the question applies to.
const MISSING_TOKENS = new Set(["", "n/a", "na", "#n/a", "not applicable"]);

export function isMissing(raw: string | undefined | null): boolean {
  if (raw === undefined || raw === null) return true;
  return MISSING_TOKENS.has(raw.normalize("NFKC").trim().toLowerCase());
}

/** Case-, width- and whitespace-insensitive key used to merge "Yes" / "yes " / "ＹＥＳ". */
export function normalizeKey(raw: string): string {
  return raw.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

// ── Numbers ───────────────────────────────────────────────────────────────────

/**
 * Parses "12", "-3.5", "1,200", "¥1,200", "８０", "45%". Returns null for anything
 * else, including "1,2" (which could be a list) and values with units ("3 hours").
 */
export function parseNumber(raw: string): number | null {
  const s = raw
    .normalize("NFKC")
    .trim()
    .replace(/^−/, "-")
    .replace(/^([+-]?)\s*[¥$€£]\s*/, "$1")
    .replace(/\s*%$/, "");
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ""));
  return null;
}

// ── Splitting multiple-selection answers ──────────────────────────────────────

const OPENERS = "([{「『";
const CLOSERS = ")]}」』";

/** A comma between digits followed by exactly three digits is a thousands separator ("5,000"). */
function isThousandsComma(s: string, i: number): boolean {
  return /\d/.test(s[i - 1] ?? "") && /^\d{3}(?!\d)/.test(s.slice(i + 1));
}

function splitCore(s: string, delimiter: SelectionDelimiter, protect: boolean): { pieces: string[]; depth: number } {
  const pieces: string[] = [];
  let cur = "";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (protect) {
      if (OPENERS.includes(ch)) depth++;
      else if (CLOSERS.includes(ch) && depth > 0) depth--;
    }
    const splitHere =
      ch === delimiter && depth === 0 && !(delimiter === "," && isThousandsComma(s, i));
    if (splitHere) {
      pieces.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  pieces.push(cur);
  return { pieces, depth };
}

/** Comparison key that ignores spacing around delimiters. */
function optionKey(s: string): string {
  return normalizeKey(s).replace(/\s*[,;|、]\s*/g, ",");
}

/**
 * Splits one multiple-selection answer into its selected options.
 *
 * NOT a blind split. A delimiter is ignored when it is
 *  - inside brackets: "Sports (soccer, tennis), Music" → 2 options
 *  - a thousands separator: "¥5,000" stays whole
 *  - part of a declared option: with knownOptions ["Fast food, snacks"], that
 *    option is kept whole (the longest declared option wins)
 */
export function splitSelections(
  raw: string,
  delimiter: SelectionDelimiter,
  knownOptions?: string[]
): string[] {
  const s = raw.normalize("NFKC");
  let { pieces, depth } = splitCore(s, delimiter, true);
  // An unclosed bracket (e.g. "1) foo, 2) bar") must not swallow the rest of the answer.
  if (depth > 0) pieces = splitCore(s, delimiter, false).pieces;

  const trimmed = pieces.map((p) => p.trim()).filter((p) => p.length > 0);
  if (!knownOptions || knownOptions.length === 0) return trimmed;

  const known = new Map(knownOptions.map((o) => [optionKey(o), o.normalize("NFKC").trim()]));
  const out: string[] = [];
  let i = 0;
  while (i < trimmed.length) {
    let merged = 0;
    for (let j = trimmed.length; j > i + 1; j--) {
      const candidate = trimmed.slice(i, j).join(delimiter);
      const canonical = known.get(optionKey(candidate));
      if (canonical !== undefined) {
        out.push(canonical);
        merged = j - i;
        break;
      }
    }
    if (merged > 0) {
      i += merged;
    } else {
      out.push(known.get(optionKey(trimmed[i])) ?? trimmed[i]);
      i++;
    }
  }
  return out;
}
