/**
 * Display-label helpers.
 *
 * IMPORTANT: these functions are for user-facing text ONLY.
 * Never use getDisplayLabel in data lookups, comparisons, or CSV parsing —
 * always use the original column name there.
 */

// ── Matrix prefix inference ───────────────────────────────────────────────────

function inferMatrixPrefix(question: string): string {
  if (/how much.*money|money.*month|spending|spent on/i.test(question))
    return "Monthly spending on";
  if (/how often|frequency/i.test(question)) return "How often:";
  if (/how important/i.test(question)) return "Importance of";
  if (/how satisfied/i.test(question)) return "Satisfaction with";
  if (/how (good|well)|quality/i.test(question)) return "Quality of";
  if (/how (many|much)/i.test(question)) return "Amount of";
  return "";
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Converts a raw Google Forms column name into a short, student-readable label.
 *
 * Handles:
 *   - Matrix questions:  "Question text [Sub-item]"  →  "Monthly spending on clothes"
 *   - What/Do/Are/Have:  "What is your gender?"       →  "Gender"
 *   - Fallback:          strip trailing "?" and capitalize
 *
 * The original column name must be preserved internally for all data operations.
 */
export function getDisplayLabel(col: string): string {
  const s = col.trim();

  // Pattern 1: Google Forms matrix — "Question text [Sub-item]"
  const bracketMatch = s.match(/^(.*?)\s*\[(.+?)\]\s*$/);
  if (bracketMatch) {
    const [, question, item] = bracketMatch;
    const prefix = inferMatrixPrefix(question);
    const cleanItem = item.trim().toLowerCase();
    return prefix ? `${prefix} ${cleanItem}` : capitalize(cleanItem);
  }

  // Pattern 2: "What is your X?" or "What's your X?" → "X"
  const whatIsYour = s.match(/^what(?:'s| is) your (.+?)\s*\??\s*$/i);
  if (whatIsYour) return capitalize(whatIsYour[1].trim());

  // Pattern 3: "Do you do X?" → strip "Do you do" + leading article → "X"
  const doYouDo = s.match(/^do you do (.+?)\s*\??\s*$/i);
  if (doYouDo) {
    const rest = doYouDo[1].trim().replace(/^(a|an|the) /i, "");
    return capitalize(rest);
  }

  // Pattern 4: "Do you X?" → "X"
  const doYou = s.match(/^do you (.+?)\s*\??\s*$/i);
  if (doYou) return capitalize(doYou[1].trim());

  // Pattern 5: "Are you X?" → "X"
  const areYou = s.match(/^are you (.+?)\s*\??\s*$/i);
  if (areYou) return capitalize(areYou[1].trim());

  // Pattern 6: "Have you (ever) X?" → "X"
  const haveYou = s.match(/^have you (?:ever )?(.+?)\s*\??\s*$/i);
  if (haveYou) return capitalize(haveYou[1].trim());

  // Fallback: strip trailing "?" and capitalize
  return capitalize(s.replace(/\?\s*$/, ""));
}
