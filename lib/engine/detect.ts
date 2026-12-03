import type {
  Detection,
  DetectionConfidence,
  OrderSource,
  Question,
  QuestionOverride,
  QuestionType,
  SelectionDelimiter,
} from "./types";
import { inferTextOrdinal, numericScaleLevels } from "./ordinal";
import { isMissing, normalizeKey, parseNumber, splitSelections } from "./values";

/**
 * Question-type detection.
 *
 * Detection only LABELS a column. It never removes one: whatever the type, the
 * column still gets descriptive statistics. Thresholds below therefore only
 * influence the suggested type and how confident we are; whenever confidence is
 * not "high", `needsReview` is set so the student can correct it.
 */

// ── Header hints ──────────────────────────────────────────────────────────────

const META_HEADER =
  /^(timestamp|time stamp|submitted(?: at)?|submission time|response id|respondent id|e-?mail(?: address)?|タイムスタンプ|メール(?:アドレス)?)$/i;
const DATETIME = /^\d{4}[/.-]\d{1,2}[/.-]\d{1,2}[ T]\d{1,2}:\d{2}/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MULTI_HEADER =
  /all that apply|select all|choose all|check all|multiple (?:answers?|choices?|selections?)|複数(?:選択|回答)|当てはまるもの(?:を)?(?:すべて|全て)|すべて選/i;
const SCALE_HEADER = /scale|rating|\brate\b|likert|agree|satisf|評価|満足|同意|段階/i;
const SCALE_RANGE = /(?:^|[^\d])[01]\s*(?:-|–|—|to|~|〜)\s*(?:5|7|10)(?!\d)/i;

const DELIMITERS: SelectionDelimiter[] = [",", ";", "|", "、"];

// ── Result of resolving one column ────────────────────────────────────────────

export type ResolvedQuestion = Omit<Question, "id" | "index" | "header">;

function detection(
  confidence: DetectionConfidence,
  reasons: string[],
  alternatives: QuestionType[] = []
): Detection {
  return {
    confidence,
    needsReview: confidence === "medium" || confidence === "low",
    reasons,
    alternatives,
  };
}

function wordCount(s: string): number {
  const spaced = s.trim().split(/\s+/).filter(Boolean).length;
  // Japanese has no spaces; approximate with length / 4 so long sentences read as long text.
  return Math.max(spaced, /[぀-ヿ一-鿿]/.test(s) ? Math.ceil(s.length / 4) : 0);
}

/** Answers that read like sentences: long on average, or mostly ending with sentence punctuation. */
function looksLikeSentences(valid: string[]): boolean {
  if (valid.length === 0) return false;
  const avgWords = valid.reduce((s, v) => s + wordCount(v), 0) / valid.length;
  const punctuated = valid.filter((v) => /[.!?。！？]\s*$/.test(v.trim()) && wordCount(v) >= 3).length / valid.length;
  return avgWords >= 6 || (avgWords >= 3 && punctuated >= 0.5);
}

// ── Multiple-selection evidence ───────────────────────────────────────────────

interface MultiEvidence {
  delimiter: SelectionDelimiter;
  answersWithDelimiter: number;
  /** A split piece also appears as a complete one-option answer (strong signal). */
  standaloneInCombos: number;
  /** Splitting shrinks the vocabulary (a small set of options recombined). */
  vocabularyShrinks: boolean;
  sentenceLike: boolean;
}

function evaluateDelimiter(valid: string[], delimiter: SelectionDelimiter): MultiEvidence | null {
  const splits = valid.map((v) => splitSelections(v, delimiter));
  const isCombo = splits.map((s) => s.length > 1);
  const answersWithDelimiter = isCombo.filter(Boolean).length;
  if (answersWithDelimiter === 0) return null;

  const allTokens = new Set<string>();
  const comboTokens = new Set<string>();
  splits.forEach((s, i) =>
    s.forEach((t) => {
      const k = normalizeKey(t);
      allTokens.add(k);
      if (isCombo[i]) comboTokens.add(k);
    })
  );
  const fullAnswers = new Set(valid.map(normalizeKey));
  const standalone = new Set(valid.filter((_, i) => !isCombo[i]).map(normalizeKey));
  let standaloneInCombos = 0;
  comboTokens.forEach((t) => {
    if (standalone.has(t)) standaloneInCombos++;
  });

  const avgWords =
    [...comboTokens].reduce((sum, t) => sum + wordCount(t), 0) / Math.max(1, comboTokens.size);

  return {
    delimiter,
    answersWithDelimiter,
    standaloneInCombos,
    vocabularyShrinks: allTokens.size < fullAnswers.size,
    sentenceLike: avgWords >= 5,
  };
}

/** The most convincing delimiter for a multiple-selection reading, or null. */
function bestMultiEvidence(valid: string[]): MultiEvidence | null {
  const candidates = DELIMITERS.map((d) => evaluateDelimiter(valid, d)).filter(
    (e): e is MultiEvidence => e !== null && !e.sentenceLike
  );
  const convincing = candidates.filter((e) => e.standaloneInCombos >= 1 || e.vocabularyShrinks);
  if (convincing.length === 0) return null;
  const score = (e: MultiEvidence) =>
    (e.standaloneInCombos >= 1 ? 2 : 0) + (e.vocabularyShrinks ? 2 : 0) + e.answersWithDelimiter / 1000;
  return convincing.sort((a, b) => score(b) - score(a))[0];
}

// ── Numeric reading ───────────────────────────────────────────────────────────

function numericScaleReading(
  header: string,
  nums: number[]
): { ordinal: boolean; confidence: DetectionConfidence; reason: string } | null {
  if (!nums.every(Number.isInteger)) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const distinct = new Set(nums).size;
  if (distinct < 2) return null;

  const h = header.normalize("NFKC");
  const explicit = SCALE_RANGE.test(h);
  const hinted = explicit || SCALE_HEADER.test(h);

  if (hinted && min >= 0 && max <= 10) {
    return {
      ordinal: true,
      confidence: explicit ? "high" : "medium",
      reason: `The question wording suggests a rating scale and the answers are whole numbers from ${min} to ${max}.`,
    };
  }
  if (!hinted && min >= 1 && min <= 2 && max <= 7) {
    return {
      ordinal: true,
      confidence: "low",
      reason: `Whole numbers from ${min} to ${max} usually come from a rating scale, but could also be counts.`,
    };
  }
  return null;
}

// ── Main detection ────────────────────────────────────────────────────────────

function validValues(raw: (string | undefined)[]): string[] {
  return raw.filter((v) => !isMissing(v)).map((v) => v!.trim());
}

function distinctLabels(valid: string[]): string[] {
  const seen = new Map<string, string>();
  for (const v of valid) {
    const k = normalizeKey(v);
    if (!seen.has(k)) seen.set(k, v);
  }
  return [...seen.values()];
}

/** Detects the type (and type-specific settings) of one column without any student input. */
export function detectQuestionAuto(header: string, raw: (string | undefined)[]): ResolvedQuestion {
  const valid = validValues(raw);
  const h = header.normalize("NFKC").trim();

  // 1. Nothing answered
  if (valid.length === 0) {
    return {
      type: "open_ended",
      detection: detection("low", ["Nobody answered this question, so its type cannot be detected."], [
        "single_choice",
        "numeric",
      ]),
    };
  }

  // 2. Metadata (timestamp / e-mail)
  const dateShare = valid.filter((v) => DATETIME.test(v.normalize("NFKC"))).length / valid.length;
  if (META_HEADER.test(h) || dateShare >= 0.9) {
    return {
      type: "metadata",
      detection: detection("high", [
        dateShare >= 0.9
          ? "Answers look like date-and-time stamps added by the form."
          : "The column name is a standard form field (timestamp or e-mail).",
      ]),
    };
  }
  if (valid.every((v) => EMAIL.test(v))) {
    return { type: "metadata", detection: detection("high", ["Answers look like e-mail addresses."]) };
  }

  // 3. Numbers
  const nums = valid.map(parseNumber);
  if (nums.every((n): n is number => n !== null)) {
    const scale = numericScaleReading(h, nums);
    if (scale) {
      const levels = numericScaleLevels(nums, header);
      return {
        type: "ordinal",
        ordinalOrder: levels,
        orderSource: "numeric_codes",
        numericCoded: true,
        detection: detection(scale.confidence, [scale.reason], ["numeric"]),
      };
    }
    const allInts = nums.every(Number.isInteger);
    const max = Math.max(...nums);
    const ambiguous = allInts && max <= 10;
    return {
      type: "numeric",
      detection: detection(
        ambiguous ? "medium" : "high",
        ["All answers are numbers."],
        ambiguous ? ["ordinal"] : []
      ),
    };
  }

  // 4. Multiple selection — never for sentence-like written answers that merely contain commas,
  // unless the question itself says several answers may be chosen.
  const headerSaysMulti = MULTI_HEADER.test(h);
  const evidence = headerSaysMulti || !looksLikeSentences(valid) ? bestMultiEvidence(valid) : null;
  if (evidence) {
    const strong = evidence.standaloneInCombos >= 1 && evidence.vocabularyShrinks;
    return {
      type: "multiple_choice",
      delimiter: evidence.delimiter,
      detection: detection(
        strong || headerSaysMulti ? "high" : "medium",
        [
          `${evidence.answersWithDelimiter} answers list several options separated by "${evidence.delimiter}", and the same options recur on their own or in other combinations.`,
        ],
        ["single_choice"]
      ),
    };
  }
  if (headerSaysMulti) {
    return {
      type: "multiple_choice",
      delimiter: ",",
      detection: detection(
        "medium",
        ['The question says several answers may be chosen, but every respondent gave a single option.'],
        ["single_choice"]
      ),
    };
  }

  // 5. Ordinal text (rating scale words or numeric ranges)
  const labels = distinctLabels(valid);
  const ordinal = inferTextOrdinal(labels);
  if (ordinal) {
    return {
      type: "ordinal",
      ordinalOrder: ordinal.order,
      orderSource: ordinal.source,
      detection: detection(ordinal.ambiguous ? "medium" : "high", [ordinal.reason], ["single_choice"]),
    };
  }

  // 6. Open-ended vs single choice
  const n = valid.length;
  const ratio = labels.length / n;
  const avgWords = valid.reduce((s, v) => s + wordCount(v), 0) / n;
  const avgLen = valid.reduce((s, v) => s + v.length, 0) / n;
  const longText = avgWords >= 4 || avgLen >= 30;

  // Full sentences are written answers even when several people wrote the same sentence.
  if (longText && (ratio >= 0.5 || looksLikeSentences(valid))) {
    return {
      type: "open_ended",
      detection: detection(ratio >= 0.8 || looksLikeSentences(valid) ? "high" : "medium", ["Answers are written sentences."], [
        "single_choice",
      ]),
    };
  }
  if (!longText && ratio > 0.5 && n >= 6) {
    return {
      type: "open_ended",
      detection: detection(
        "low",
        [`${labels.length} different short answers from ${n} respondents; this may be free text or a choice question with many options.`],
        ["single_choice"]
      ),
    };
  }
  if (!longText && ratio > 0.5) {
    return {
      type: "single_choice",
      detection: detection(
        "low",
        [`Nearly every respondent gave a different answer (${labels.length} of ${n}); this may be free text.`],
        ["open_ended"]
      ),
    };
  }
  return {
    type: "single_choice",
    detection: detection(
      ratio > 0.3 ? "medium" : "high",
      [`${labels.length} distinct answers from ${n} respondents.`],
      ratio > 0.3 ? ["open_ended"] : []
    ),
  };
}

// ── Applying manual corrections ───────────────────────────────────────────────

/**
 * Detects a column's type, then applies the student's override, if any.
 *
 * Override rules:
 *  - `type` forces the type.
 *  - Without `type`: `ordinalOrder` implies ordinal; `options` or `delimiter` imply multiple_choice.
 *  - Type-specific settings the student did not give are inferred where possible.
 */
export function resolveQuestion(
  header: string,
  raw: (string | undefined)[],
  override?: QuestionOverride
): ResolvedQuestion {
  const auto = detectQuestionAuto(header, raw);
  if (!override) return auto;

  const forcedType: QuestionType | undefined =
    override.type ??
    (override.ordinalOrder
      ? "ordinal"
      : override.options || override.delimiter
      ? "multiple_choice"
      : undefined);
  if (!forcedType) return auto;

  const valid = validValues(raw);
  const manual = detection("manual", ["Set manually."]);

  if (forcedType === "multiple_choice") {
    const delimiter =
      override.delimiter ??
      auto.delimiter ??
      bestMultiEvidence(valid)?.delimiter ??
      (",");
    return { type: forcedType, detection: manual, delimiter, options: override.options };
  }

  if (forcedType === "ordinal") {
    if (override.ordinalOrder && override.ordinalOrder.length > 0) {
      return {
        type: forcedType,
        detection: manual,
        ordinalOrder: override.ordinalOrder,
        orderSource: "manual" as OrderSource,
      };
    }
    // Reuse the automatic inference when the column was already ordinal.
    if (auto.type === "ordinal") {
      return { ...auto, detection: manual };
    }
    const nums = valid.map(parseNumber);
    if (valid.length > 0 && nums.every((n): n is number => n !== null)) {
      return {
        type: forcedType,
        detection: manual,
        ordinalOrder: numericScaleLevels(nums, header),
        orderSource: "numeric_codes",
        numericCoded: true,
      };
    }
    const inferred = inferTextOrdinal(distinctLabels(valid));
    return {
      type: forcedType,
      detection: manual,
      ordinalOrder: inferred?.order,
      orderSource: inferred?.source ?? "unknown",
    };
  }

  return { type: forcedType, detection: manual };
}
