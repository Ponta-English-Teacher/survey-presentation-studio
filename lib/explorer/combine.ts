/**
 * Five-point scales shown as three categories (lower two, middle, upper two).
 * A display setting only: counts are added up from the original answers and
 * the survey data is never changed. Shared by the graphs and the Gamma prompt.
 */
import type { GroupComparison } from "../engine";

/** True when the compared question is a five-point scale that can be shown as three categories. */
export function canCombine(comparison: GroupComparison): boolean {
  const s = comparison.groups[0]?.analysis.stats;
  return !!s && s.kind === "categorical" && s.ordered && s.options.length === 5;
}

export function combinedOptions(
  labels: string[],
  numeric: boolean,
): { label: string; members: string[] }[] {
  const [a, b, c, d, e] = labels;
  if (numeric) {
    return [
      { label: `Negative (${a}+${b})`, members: [a, b] },
      { label: `Neutral (${c})`, members: [c] },
      { label: `Positive (${d}+${e})`, members: [d, e] },
    ];
  }
  return [
    { label: `${a} + ${b}`, members: [a, b] },
    { label: c, members: [c] },
    { label: `${d} + ${e}`, members: [d, e] },
  ];
}
