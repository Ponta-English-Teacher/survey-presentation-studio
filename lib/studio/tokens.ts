/**
 * Protects numbers (and the group they belong to) during translation.
 *
 * Before a sentence is sent to the AI, every group name, "6 of 23 (26.1%)",
 * percentage and number is replaced by a marker ⟦1⟧, ⟦2⟧ … in order. The AI
 * never sees or writes the numbers. Its Japanese must contain the same
 * markers, once each, in the same order; the app then fills them in from the
 * English sentence. A swapped, lost, repeated or invented number is refused.
 */
import type { Reading } from "./furigana";

export interface Token {
  en: string;
  kind: "group" | "fraction" | "percent" | "count" | "number";
  /** Group tokens: the English group label. Others: ready-made Japanese. */
  ja: string;
  readings: Reading[];
}

export interface Template {
  text: string;
  tokens: Token[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NUM = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const UNITS = String.raw`(?:\s+(written answers|answers|responses|comments|students|respondents|people)(?![A-Za-z]))?`;

const counterReading = (n: string, unit: "人" | "件"): Reading[] => {
  if (unit === "件") return [["件", "けん"]];
  if (n === "1") return [["1人", "ひとり"]];
  if (n === "2") return [["2人", "ふたり"]];
  return [["人", "にん"]];
};

function fraction(k: string, n: string, pct: string | undefined, noun: string | undefined): Token {
  const unit = noun && /answer|response|comment/.test(noun) ? "件" : "人";
  const tail = pct ? `（${pct}%）` : "";
  const total: Reading[] = unit === "人" ? [["人中", "にんちゅう"]] : [["件中", "けんちゅう"]];
  return { en: "", kind: "fraction", ja: `${n}${unit}中${k}${unit}${tail}`, readings: [...total, ...counterReading(k, unit)] };
}

/** Replaces group names and numbers in an English sentence with numbered markers. */
export function protect(source: string, groups: string[] = []): Template {
  // Group names only matter next to numbers; names that are just numbers are handled as numbers.
  const names = /\d/.test(source) ? [...groups].filter((g) => /\p{L}/u.test(g)).sort((a, b) => b.length - a.length) : [];
  const parts = [
    ...(names.length ? [`(?<group>(?<![\\p{L}\\p{N}])(?:${names.map(escape).join("|")})(?![\\p{L}\\p{N}]))`] : []),
    `(?<frac>(?<k>${NUM})\\s+of\\s+(?:the\\s+)?(?<n>${NUM})(?:\\s*\\((?<fp>${NUM})%\\))?${UNITS})`,
    `(?<size>\\(n\\s*=\\s*(?<s>${NUM})\\))`,
    `(?<pct>(?<p>${NUM})%)`,
    `(?<num>${NUM})`,
  ];
  const tokens: Token[] = [];
  const text = source.replace(new RegExp(parts.join("|"), "gu"), (...args) => {
    const m = args[args.length - 1] as Record<string, string | undefined>;
    const en = args[0] as string;
    let token: Token;
    if (m.group) token = { en, kind: "group", ja: en, readings: [] };
    else if (m.frac) token = { ...fraction(m.k!, m.n!, m.fp, en.match(new RegExp(`${UNITS}$`))?.[1]), en };
    else if (m.size) token = { en, kind: "count", ja: `（n = ${m.s}）`, readings: [] };
    else if (m.pct) token = { en, kind: "percent", ja: en, readings: [] };
    else token = { en, kind: "number", ja: en, readings: [] };
    tokens.push(token);
    return `⟦${tokens.length}⟧`;
  });
  return { text, tokens };
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** Causation or proof in Japanese. */
const JA_CAUSE = /証明|引き起こ|が原因で|原因となっ|原因になっ/;
const EN_CAUSE = /\b(prove[sd]?|proof|causes?|caused|leads?\s+to|led\s+to|because|due to|reason)\b/i;
const EN_HEDGE = /\b(may|might|possibl[ey]|perhaps|probably|likely|suggests?|seems?|appears?|tends?|could)\b/i;
const JA_HEDGE = /かもしれ|可能性|考えられ|よう(です|だ|に)|傾向|示唆|うかがえ|思われ|思い|思う|でしょう|だろう|らしい|そうです|うる|得る|推測|おそらく|多分/;

/** Why a translated template cannot be used, or null. `strict` adds the meaning checks (not for practice mode). */
export function translationProblem(source: string, template: Template, ja: string, strict = true): string | null {
  if (!ja.trim()) return "The Japanese was empty.";
  const found = [...ja.matchAll(/⟦(\d+)⟧/g)].map((m) => Number(m[1]));
  const wanted = template.tokens.map((_, i) => i + 1);
  if (found.join(",") !== wanted.join(",")) return "Numbers or group names were missing, repeated or moved.";
  for (const m of ja.matchAll(/⟦(\d+)⟧\s*(人|%|％|パーセント)?/g)) {
    const kind = template.tokens[Number(m[1]) - 1]?.kind;
    if (m[2] && (kind === "fraction" || kind === "percent")) return "A unit was added to a number that already has one.";
  }
  const rest = ja.replace(/⟦\d+⟧/g, "").normalize("NFKC");
  const allowed = new Set(NUMBER_WORDS.map((w, i) => (new RegExp(`\\b${w}\\b`, "i").test(source) ? String(i) : "")));
  if ((rest.match(/\d+/g) ?? []).some((d) => !allowed.has(d))) return "It added a number that is not in the English.";
  if (/[%％]/.test(rest)) return "It added a percentage.";
  if (strict) {
    if (!/[ぁ-ゖァ-ヶ\p{Script=Han}]/u.test(rest) && /\p{L}{2,}\s+\p{L}{2,}/u.test(template.text.replace(/⟦\d+⟧/g, ""))) return "It was not translated into Japanese.";
    if (JA_CAUSE.test(ja) && !EN_CAUSE.test(source)) return "It added a claim about causes or proof.";
    if (EN_HEDGE.test(source) && !JA_HEDGE.test(ja)) return "It lost the careful wording (may, might, suggests).";
  }
  return null;
}
