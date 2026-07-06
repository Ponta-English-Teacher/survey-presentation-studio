import type { PresentationFinding } from "./findings";
import type { PivotTable } from "./csv";
import { getDisplayLabel } from "./display";

// ── Low-level helpers ─────────────────────────────────────────────────────────

function pct(n: number, total: number): string {
  return `${Math.round((n / total) * 100)}%`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── Amount formatting ─────────────────────────────────────────────────────────

function isMoneyLabel(label: string): boolean {
  return /yen|¥|円|\d+,\d{3}|,000|\d+万|万円/i.test(label) ||
    /^(less than|more than|under|over|~|about|around|approximately)\s*\d/i.test(label);
}

/**
 * "Less than 5,000 yen" → "less than ¥5,000"
 * "~10,000 yen"         → "around ¥10,000"
 */
function formatMoney(label: string): string {
  return label
    .replace(/~\s*(\d)/g, "around ¥$1")
    .replace(/approximately\s+(\d)/gi, "around ¥$1")
    .replace(/about\s+(\d)/gi, "around ¥$1")
    .replace(/less than\s+(\d)/gi, "less than ¥$1")
    .replace(/more than\s+(\d)/gi, "more than ¥$1")
    .replace(/under\s+(\d)/gi, "less than ¥$1")
    .replace(/over\s+(\d)/gi, "more than ¥$1")
    .replace(/(\d[\d,]+)\s*(yen|円)/gi, "¥$1")
    .replace(/¥\s+/g, "¥")
    .trim();
}

// ── Column semantics ──────────────────────────────────────────────────────────

/**
 * What is the result variable *measuring*?
 * Used in pivot observations: "Clothing spending may differ by gender."
 */
function toResultNoun(colLabel: string): string {
  const lc = colLabel.toLowerCase();
  if (/socializ|friend|hangout|outing/i.test(lc)) return "socialization spending";
  if (/cloth|fashion|apparel/i.test(lc)) return "clothing spending";
  if (/food|eating|meal|lunch|dinner|canteen|cafeteria|restaurant/i.test(lc)) return "food spending";
  if (/transport|commute|fare|train|bus|subway/i.test(lc)) return "transportation spending";
  if (/leisure|entertainment|hobby|recreation/i.test(lc)) return "leisure spending";
  if (/music|concert/i.test(lc)) return "music spending";
  if (/cosmetic|beauty|makeup/i.test(lc)) return "cosmetics spending";
  if (/book|education|study material/i.test(lc)) return "education spending";
  if (/phone|mobile|data plan/i.test(lc)) return "phone costs";
  if (/game|gaming/i.test(lc)) return "gaming spending";
  if (/drink|alcohol|bar/i.test(lc)) return "drinking spending";
  if (/exercise|sport|work.?out/i.test(lc)) return "exercise habits";
  if (/study|homework|academic/i.test(lc)) return "study habits";
  if (/sleep|rest/i.test(lc)) return "sleep patterns";
  if (/social media|sns/i.test(lc)) return "social media use";
  // Strip generic words, keep the topic
  const stripped = colLabel
    .replace(/monthly|weekly|annual|yearly|daily|total|average|expenditure|spending|cost|amount|expense|budget/gi, "")
    .trim()
    .toLowerCase();
  return stripped || colLabel.toLowerCase();
}

/**
 * Short noun for "spend X on [this]".
 * "Monthly clothing expenditure" → "clothes"
 */
function toSpendingOn(colLabel: string): string {
  const lc = colLabel.toLowerCase();
  if (/socializ|friend|hangout|outing/i.test(lc)) return "socialization";
  if (/cloth|fashion|apparel/i.test(lc)) return "clothes";
  if (/food|eating|meal|lunch|dinner|canteen|cafeteria|restaurant/i.test(lc)) return "food";
  if (/transport|commute|fare|train|bus|subway/i.test(lc)) return "transportation";
  if (/leisure|entertainment|hobby|recreation/i.test(lc)) return "leisure";
  if (/music|concert/i.test(lc)) return "music";
  if (/cosmetic|beauty|makeup/i.test(lc)) return "cosmetics";
  if (/book|education|study material/i.test(lc)) return "books and study materials";
  if (/phone|mobile|data plan/i.test(lc)) return "phone costs";
  if (/game|gaming/i.test(lc)) return "gaming";
  if (/drink|alcohol|bar/i.test(lc)) return "drinks";
  const stripped = colLabel
    .replace(/monthly|weekly|annual|yearly|daily|total|average|expenditure|spending|cost|amount|expense|budget/gi, "")
    .trim()
    .toLowerCase();
  return stripped || colLabel.toLowerCase();
}

// ── Yes/No verb derivation ────────────────────────────────────────────────────

function yesVerb(col: string): string | null {
  if (/part.?time|baito/i.test(col)) return "have a part-time job";
  if (/car|driv/i.test(col)) return "own or drive a car";
  if (/smartphone|phone/i.test(col)) return "own a smartphone";
  if (/\blive alone\b|living alone/i.test(col)) return "live alone";
  if (/club|circle/i.test(col)) return "participate in club activities";
  if (/exercise|work.?out|sport/i.test(col)) return "exercise regularly";
  if (/cook|homemade/i.test(col)) return "cook their own meals";
  if (/smoke|tobacco/i.test(col)) return "smoke";
  if (/alcohol|drink/i.test(col)) return "drink alcohol";
  if (/scholarship/i.test(col)) return "receive a scholarship";
  if (/live with family|live with parents/i.test(col)) return "live with their family";
  return null;
}

function noVerb(col: string): string | null {
  const yes = yesVerb(col);
  if (!yes) return null;
  return yes
    .replace(/^have a /i, "do not have a ")
    .replace(/^own or drive/i, "do not own or drive")
    .replace(/^own a /i, "do not own a ")
    .replace(/^live alone/i, "do not live alone")
    .replace(/^participate/i, "do not participate")
    .replace(/^exercise/i, "do not exercise")
    .replace(/^cook/i, "do not cook")
    .replace(/^smoke/i, "do not smoke")
    .replace(/^drink alcohol/i, "do not drink alcohol")
    .replace(/^receive/i, "do not receive")
    .replace(/^live with/i, "do not live with");
}

// ── Response → observational phrase ──────────────────────────────────────────

/**
 * Converts one survey response label into a verb phrase describing
 * what the participant *does*, *is*, or *has*.
 *
 * The words "chose", "responded", "answered", "selected", "survey option"
 * must never appear in the output.
 */
function toPhrase(responseLabel: string, columnDisplayLabel: string): string {
  const label = responseLabel.trim();
  const col = columnDisplayLabel.toLowerCase();

  // ── Yes ───────────────────────────────────────────────────────────────────
  if (/^yes$/i.test(label)) {
    const verb = yesVerb(col);
    if (verb) return verb;
    // Generic yes fallback: avoid "said yes to"
    return `have ${columnDisplayLabel.toLowerCase()}`;
  }

  // ── No ────────────────────────────────────────────────────────────────────
  if (/^no$/i.test(label)) {
    const verb = noVerb(col);
    if (verb) return verb;
    return `do not have ${columnDisplayLabel.toLowerCase()}`;
  }

  // ── Money / amount ────────────────────────────────────────────────────────
  if (
    isMoneyLabel(label) ||
    /spend|spending|budget|income|earning|allowance|money|amount|expenditure/i.test(col)
  ) {
    const amount = isMoneyLabel(label) ? formatMoney(label) : label;
    if (/earn|income|salary|wage/i.test(col)) return `earn ${amount} per month`;
    if (/save|saving/i.test(col)) return `save ${amount} per month`;
    const on = toSpendingOn(columnDisplayLabel);
    return `spend ${amount} on ${on}`;
  }

  // ── Frequency ─────────────────────────────────────────────────────────────
  if (/^(always|very often|often|sometimes|rarely|seldom|never|occasionally)$/i.test(label)) {
    const freq = label.toLowerCase();
    if (/exercise|work.?out|sport/i.test(col)) return `${freq} exercise`;
    if (/cook|meal prep/i.test(col)) return `${freq} cook their own meals`;
    if (/study|homework/i.test(col)) return `${freq} study outside class`;
    if (/eat out|restaurant/i.test(col)) return `${freq} eat out`;
    if (/social media|sns/i.test(col)) return `${freq} use social media`;
    if (/shop|shopping/i.test(col)) return `${freq} go shopping`;
    // Generic frequency
    const topic = col.replace(/frequency|how often|habits?/gi, "").trim();
    return topic ? `${freq} ${topic}` : freq;
  }

  // ── Likert agreement ──────────────────────────────────────────────────────
  if (/^(strongly agree|agree|neutral|neither|disagree|strongly disagree)$/i.test(label)) {
    const cleaned = col.replace(/do you|are you|would you|feel|think|believe/gi, "").trim();
    return `${label.toLowerCase()} that ${cleaned || columnDisplayLabel.toLowerCase()}`;
  }

  // ── Transportation ────────────────────────────────────────────────────────
  if (/^(train|bus|car|bicycle|bike|on foot|walking|walk|subway|metro|motorcycle)/i.test(label)) {
    return `commute by ${label.toLowerCase()}`;
  }

  // ── Living situation ──────────────────────────────────────────────────────
  if (/^(alone|with family|with parents|dormitory|dorm|shared|apartment|share house)/i.test(label)) {
    return `live ${label.toLowerCase()}`;
  }

  // ── Gender ────────────────────────────────────────────────────────────────
  if (/^(male|female|man|woman|other|non.?binary)/i.test(label) && /gender|sex/i.test(col)) {
    return `identify as ${label.toLowerCase()}`;
  }

  // ── Year / grade ──────────────────────────────────────────────────────────
  if (
    /^(1st|2nd|3rd|4th|first|second|third|fourth)/i.test(label) &&
    /year|grade/i.test(col)
  ) {
    return `are in their ${label.toLowerCase()} year`;
  }

  // ── Fallback: describe the person's state, not their survey action ─────────
  // For short categorical labels (living situation, job type, etc.)
  if (label.length <= 40 && !/[{}[\]()]/.test(label)) {
    return `have a ${columnDisplayLabel.toLowerCase()} of ${label.toLowerCase()}`;
  }
  return `fall in the "${label}" category for ${columnDisplayLabel.toLowerCase()}`;
}

// ── Pivot analysis ────────────────────────────────────────────────────────────

/**
 * For a 2-row pivot table, determines which cause group tends toward
 * higher column indices (= "more" of the result variable, assuming ordered columns).
 * Returns null when direction is ambiguous or pivot has ≠ 2 rows.
 */
function pivotHigherGroup(pivot: PivotTable): string | null {
  if (pivot.rowLabels.length !== 2) return null;
  const averages = pivot.rowLabels.map((_, ri) => {
    const total = pivot.rowTotals[ri];
    if (total === 0) return 0;
    let sum = 0;
    for (let ci = 0; ci < pivot.colLabels.length; ci++) {
      sum += pivot.cells[ri][ci] * ci;
    }
    return sum / total;
  });
  const diff = Math.abs(averages[0] - averages[1]);
  if (diff < 0.3) return null; // not meaningfully different
  return averages[0] > averages[1] ? pivot.rowLabels[0] : pivot.rowLabels[1];
}

// ── Pivot observation builder ─────────────────────────────────────────────────

function buildPivotObservation(
  finding: PresentationFinding,
  pivot: PivotTable,
  causeLabel: string,
  resultLabel: string
): string {
  const resultNoun = toResultNoun(resultLabel);
  const spendingOn = toSpendingOn(resultLabel);

  if (finding.type === "relationship") {
    const higherGroup = pivotHigherGroup(pivot);

    if (higherGroup !== null && pivot.rowLabels.length === 2) {
      if (/^yes$/i.test(higherGroup)) {
        const verb = yesVerb(causeLabel.toLowerCase());
        if (verb) return `Students who ${verb} may spend more on ${spendingOn}.`;
        return `Students with ${causeLabel.toLowerCase()} may show higher ${resultNoun}.`;
      }
      if (/^no$/i.test(higherGroup)) {
        const verb = noVerb(causeLabel.toLowerCase());
        if (verb) return `Students who ${verb} may spend more on ${spendingOn}.`;
        return `Students without ${causeLabel.toLowerCase()} may show higher ${resultNoun}.`;
      }
      // Named group (e.g. "Male", "Female")
      return `Students who are "${higherGroup}" may show higher ${resultNoun}.`;
    }

    // No clear direction or more than 2 groups
    return `${capitalize(resultNoun)} may differ by ${causeLabel.toLowerCase()}.`;
  }

  if (finding.type === "inconclusive") {
    if (
      pivot.rowLabels.length === 2 &&
      /^yes$/i.test(pivot.rowLabels[0]) &&
      /^no$/i.test(pivot.rowLabels[1])
    ) {
      const verb = yesVerb(causeLabel.toLowerCase());
      if (verb) {
        return `Students who ${verb} and those who do not showed similar ${spendingOn} patterns.`;
      }
    }
    return `${capitalize(causeLabel)} did not appear to affect ${resultNoun}.`;
  }

  return finding.whyInteresting;
}

// ── Single column observation ─────────────────────────────────────────────────

function buildSingleColumnObservation(
  finding: PresentationFinding,
  entries: [string, number][],
  colLabel: string,
  total: number
): string {
  if (entries.length === 0) return finding.whyInteresting;
  const [topLabel, topCount] = entries[0];
  const topPct = pct(topCount, total);

  if (finding.type === "comparison" && entries.length >= 2) {
    const [bottomLabel, bottomCount] = entries[entries.length - 1];
    const bottomPct = pct(bottomCount, total);
    const topPhrase = toPhrase(topLabel, colLabel);
    const bottomPhrase = toPhrase(bottomLabel, colLabel);
    return `${topPct} of students ${topPhrase}, compared to only ${bottomPct} who ${bottomPhrase}.`;
  }

  const qualifier = topCount / total >= 0.7 ? "Almost all" : "Most";
  const phrase = toPhrase(topLabel, colLabel);
  return `${qualifier} students (${topPct}) ${phrase}.`;
}

// ── Public exports ────────────────────────────────────────────────────────────

/**
 * Returns an observational description of a finding — describing what people
 * *do*, *are*, or *have* rather than what they "chose" on a questionnaire.
 *
 * Display-only: never mutates any data or counts.
 */
export function toObservation(
  finding: PresentationFinding,
  categoryCounts: Array<{ column: string; counts: Record<string, number> }>,
  total: number,
  pivotTables?: PivotTable[]
): string {
  // Rankings carry ready-made observational text generated by the findings engine
  if (finding.type === "cross_category_ranking") return finding.whyInteresting;

  const ref = finding.supportingRef;

  if (ref.kind === "category_counts") {
    const cat = categoryCounts.find((c) => c.column === ref.column);
    if (!cat) return finding.whyInteresting;
    const entries = Object.entries(cat.counts) as [string, number][];
    return buildSingleColumnObservation(finding, entries, getDisplayLabel(ref.column), total);
  }

  if (ref.kind === "category_counts_multi") {
    const colLabels = ref.columns.map(getDisplayLabel).join(", ");
    const firstCat = categoryCounts.find((c) => c.column === ref.columns[0]);
    const topLabel = firstCat ? (Object.keys(firstCat.counts)[0] ?? null) : null;

    if (topLabel && /^yes$/i.test(topLabel)) {
      return `Students consistently showed the same tendency across ${ref.columns.length} different areas: ${colLabels}.`;
    }
    if (topLabel && /^no$/i.test(topLabel)) {
      return `Students consistently showed the same tendency across ${ref.columns.length} different areas: ${colLabels}.`;
    }
    if (topLabel && isMoneyLabel(topLabel)) {
      return `Students tended to spend ${formatMoney(topLabel)} across ${ref.columns.length} different categories: ${colLabels}.`;
    }
    if (topLabel) {
      // Use the phrase for the first column as the representative statement
      const firstColLabel = getDisplayLabel(ref.columns[0]);
      const phrase = toPhrase(topLabel, firstColLabel);
      return `Students consistently tend to ${phrase} — this pattern appeared across ${ref.columns.length} areas: ${colLabels}.`;
    }
    return `Students showed a consistent pattern across ${ref.columns.length} areas: ${colLabels}.`;
  }

  if (ref.kind === "pivot") {
    const causeLabel = getDisplayLabel(ref.colA);
    const resultLabel = getDisplayLabel(ref.colB);
    const pivot = pivotTables?.find((t) => t.colA === ref.colA && t.colB === ref.colB);

    if (pivot) {
      return buildPivotObservation(finding, pivot, causeLabel, resultLabel);
    }

    // No pivot data available — still avoid questionnaire language
    const resultNoun = toResultNoun(resultLabel);
    if (finding.type === "relationship") {
      return `${capitalize(resultNoun)} may differ by ${causeLabel.toLowerCase()}.`;
    }
    if (finding.type === "inconclusive") {
      return `${capitalize(causeLabel)} did not appear to affect ${resultNoun}.`;
    }
  }

  return finding.whyInteresting;
}

/**
 * Returns a semantic headline for a finding card — replacing the raw
 * finding.headline (which may contain "chose", "responses about", etc.)
 * with a plain statement about what participants do/are.
 *
 * Display-only: never mutates any data.
 */
export function toObservationHeadline(
  finding: PresentationFinding,
  categoryCounts: Array<{ column: string; counts: Record<string, number> }>,
  total: number,
  pivotTables?: PivotTable[]
): string {
  // Rankings have already-observational headlines
  if (finding.type === "cross_category_ranking") return finding.headline;

  const ref = finding.supportingRef;

  if (ref.kind === "category_counts") {
    const cat = categoryCounts.find((c) => c.column === ref.column);
    if (!cat) return finding.headline;
    const entries = Object.entries(cat.counts) as [string, number][];
    if (entries.length === 0) return finding.headline;
    const [topLabel, topCount] = entries[0];
    const colLabel = getDisplayLabel(ref.column);
    const qualifier = topCount / total >= 0.7 ? "Almost all" : "Most";
    const phrase = toPhrase(topLabel, colLabel);
    return `${qualifier} students ${phrase}`;
  }

  if (ref.kind === "category_counts_multi") {
    const firstCat = categoryCounts.find((c) => c.column === ref.columns[0]);
    const topLabel = firstCat ? (Object.keys(firstCat.counts)[0] ?? null) : null;
    if (topLabel) {
      const firstColLabel = getDisplayLabel(ref.columns[0]);
      const phrase = toPhrase(topLabel, firstColLabel);
      return `Students consistently tend to ${phrase} across ${ref.columns.length} areas`;
    }
    return finding.headline;
  }

  if (ref.kind === "pivot") {
    const causeLabel = getDisplayLabel(ref.colA);
    const resultLabel = getDisplayLabel(ref.colB);
    const resultNoun = toResultNoun(resultLabel);
    const pivot = pivotTables?.find((t) => t.colA === ref.colA && t.colB === ref.colB);

    if (finding.type === "relationship") {
      if (pivot) {
        const higherGroup = pivotHigherGroup(pivot);
        if (higherGroup && pivot.rowLabels.length === 2 && /^yes$/i.test(higherGroup)) {
          const verb = yesVerb(causeLabel.toLowerCase());
          if (verb) return `Students who ${verb} may show different ${resultNoun}`;
        }
      }
      return `${capitalize(resultNoun)} may differ by ${causeLabel.toLowerCase()}`;
    }

    if (finding.type === "inconclusive") {
      if (pivot && pivot.rowLabels.length === 2 && /^yes$/i.test(pivot.rowLabels[0])) {
        const verb = yesVerb(causeLabel.toLowerCase());
        if (verb) return `Whether students ${verb} did not appear to affect ${resultNoun}`;
      }
      return `No clear link between ${causeLabel.toLowerCase()} and ${resultNoun}`;
    }
  }

  return finding.headline;
}
