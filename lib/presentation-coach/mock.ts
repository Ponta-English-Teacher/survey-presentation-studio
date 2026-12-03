/**
 * Mock AI coach — a deterministic, rule-based stand-in for the AI, used for
 * development and tests (no API key, no cost).
 *
 * It returns exactly the shape the real AI returns (RawCoachResponse) and its
 * output goes through the same checks, so the interface behaves identically.
 * All numbers come from the request's engine evidence.
 */
import { pct } from "../explorer/findings";
import { scaleHalves } from "./evidence";
import {
  contextKeywords,
  groupPhrase,
  joinAnd,
  PROFILE_HEADER,
  q,
  relevance,
  spokenNum,
  spokenPct,
} from "./language";
import type {
  CoachContext,
  CoachFindingInput,
  CoachRequest,
  ComparisonSummary,
  GroupSummary,
  OptionSummary,
  QuestionSummary,
  RawCoachResponse,
} from "./types";

type Stmt = { kind: "observation" | "interpretation"; text: string };
const obs = (text: string): Stmt => ({ kind: "observation", text });
const interp = (text: string): Stmt => ({ kind: "interpretation", text });

function share(count: number, total: number): number {
  return total > 0 ? (count / total) * 100 : 0;
}

function byCount(options: OptionSummary[]): OptionSummary[] {
  return [...options].sort((a, b) => b.count - a.count);
}

function isProfile(header: string): boolean {
  return PROFILE_HEADER.test(header);
}

function questionRelevance(qs: QuestionSummary, words: Set<string>): number {
  return relevance([qs.header, ...(qs.options ?? []).map((o) => o.label)], words);
}

// ── B. What we can say: one question ──────────────────────────────────────────

const YES_NO = /^(yes|no)$/i;

function yesNoStatements(qs: QuestionSummary, sorted: OptionSummary[]): Stmt[] {
  const n = qs.valid;
  const [a, b] = sorted;
  const out: Stmt[] = [
    obs(`According to our survey results, ${a.count} of our ${n} respondents (${spokenPct(a.percent)}) answered ${q(a.label)} to ${q(qs.header)}.`),
  ];
  if (b) out.push(obs(`${b.count} respondent${b.count === 1 ? "" : "s"} (${spokenPct(b.percent)}) answered ${q(b.label)}.`));
  if (b && a.count === b.count) out.push(interp(`Our respondents were evenly divided on this question, which is an interesting finding in itself.`));
  else out.push(interp(`These results suggest that answering ${q(a.label)} was ${a.percent > 50 ? "more common" : "the most common answer"} among the students we surveyed.`));
  return out;
}

function categoricalStatements(qs: QuestionSummary): Stmt[] {
  const out: Stmt[] = [];
  const n = qs.valid;
  const sorted = byCount(qs.options ?? []).filter((o) => o.count > 0);
  if (sorted.length === 0) return out;
  if (sorted.every((o) => YES_NO.test(o.label.trim()))) return yesNoStatements(qs, sorted);
  const top = sorted[0];
  const tied = sorted.filter((o) => o.count === top.count);

  if (tied.length > 1 && isProfile(qs.header)) {
    out.push(
      obs(
        `Among our ${n} respondents, the numbers were evenly split: ${top.count} each for ${joinAnd(tied.map((o) => q(o.label)))} (${spokenPct(top.percent)} each).`
      )
    );
  } else if (tied.length > 1) {
    out.push(
      obs(
        `According to our survey results, ${joinAnd(tied.map((o) => q(o.label)))} were equally popular answers to ${q(qs.header)}, each chosen by ${top.count} of our ${n} respondents (${spokenPct(top.percent)}).`
      )
    );
  } else {
    out.push(
      obs(
        `According to our survey results, the most common answer to ${q(qs.header)} was ${q(top.label)}, chosen by ${top.count} of our ${n} respondents (${spokenPct(top.percent)}).`
      )
    );
    const second = sorted[1];
    if (second) out.push(obs(`This was followed by ${q(second.label)} (${second.count} respondents, ${spokenPct(second.percent)}).`));
  }

  if (sorted.length >= 3) {
    const [a, b] = sorted;
    const both = a.count + b.count;
    out.push(obs(`Together, ${q(a.label)} and ${q(b.label)} account for ${both} of ${n} answers (${spokenPct(share(both, n))}).`));
    const last = sorted[sorted.length - 1];
    if (last.count < sorted[1].count) {
      out.push(obs(`The least common answer was ${q(last.label)} (${last.count} respondent${last.count === 1 ? "" : "s"}, ${spokenPct(last.percent)}).`));
    }
  }

  if (isProfile(qs.header)) {
    out.push(interp(`This gives the audience a clear picture of who answered our survey.`));
    return out;
  }
  if (tied.length > 1) {
    out.push(interp(`These results suggest that our respondents were divided on this question, which is an interesting finding in itself.`));
  } else if (top.percent > 50) {
    out.push(interp(`These results suggest that ${q(top.label)} is the typical answer among the students we surveyed.`));
  } else {
    out.push(interp(`These results suggest that answers among our respondents were varied, although ${q(top.label)} was the most popular choice.`));
  }
  out.push(interp(`One possible explanation is that ${q(top.label)} fits the everyday experience of many of our respondents.`));
  return out;
}

function scaleStatements(qs: QuestionSummary): Stmt[] {
  const out: Stmt[] = [];
  const options = qs.options ?? [];
  const n = qs.valid;
  if (options.length < 3 || n === 0) return categoricalStatements(qs);
  const { lower, middle, upper } = scaleHalves(options);
  const up = upper.reduce((s, o) => s + o.count, 0);
  const low = lower.reduce((s, o) => s + o.count, 0);
  const ranges = qs.scaleKind === "ranges";
  const upperName = ranges ? "one of the higher ranges" : "the upper end of the scale";
  const lowerName = ranges ? "one of the lower ranges" : "the lower end";

  out.push(
    obs(`Among our respondents, ${up} of ${n} (${spokenPct(share(up, n))}) chose ${upperName} (${joinAnd(upper.map((o) => q(o.label)))}).`)
  );
  const lowText = `${low} of ${n} (${spokenPct(share(low, n))}) chose ${lowerName} (${joinAnd(lower.map((o) => q(o.label)))})`;
  out.push(obs(middle ? `${lowText}, and ${middle.count} (${spokenPct(middle.percent)}) chose ${q(middle.label)}.` : `${lowText}.`));

  const mode = byCount(options)[0];
  if (mode.count > 0) out.push(obs(`The single most common answer was ${q(mode.label)} (${mode.count} respondents, ${spokenPct(mode.percent)}).`));
  const unchosen = options.filter((o) => o.count === 0);
  if (unchosen.length > 0) out.push(obs(`One interesting finding is that nobody chose ${joinAnd(unchosen.map((o) => q(o.label)))}.`));
  if (qs.numeric) {
    out.push(obs(`As a number, the average answer was ${spokenNum(qs.numeric.mean)} (median ${spokenNum(qs.numeric.median)}).`));
  }

  const highEnd = options[options.length - 1].label;
  const lowEnd = options[0].label;
  const lean = share(up, n) - share(low, n);
  const side = ranges ? "" : " side of the scale";
  if (Math.abs(lean) < 10) {
    out.push(interp(`Answers were spread fairly evenly between the lower and higher ${ranges ? "ranges" : "ends of the scale"}, so our respondents were quite varied.`));
  } else if (lean > 0) {
    out.push(interp(`Overall, our respondents leaned towards the ${q(highEnd)}${side}.`));
  } else {
    out.push(interp(`Overall, our respondents leaned towards the ${q(lowEnd)}${side}.`));
  }
  out.push(
    interp(
      ranges
        ? `One possible explanation is that our respondents have different lifestyles, which could be an interesting point to discuss.`
        : `One possible explanation is that many of our respondents have had similar experiences related to this question.`
    )
  );
  return out;
}

function multipleStatements(qs: QuestionSummary): Stmt[] {
  const out: Stmt[] = [];
  const n = qs.valid;
  const sorted = byCount(qs.options ?? []).filter((o) => o.count > 0);
  if (sorted.length === 0) return out;
  const [top, second] = sorted;
  out.push(
    obs(
      `Our data shows that the most popular choice for ${q(qs.header)} was ${q(top.label)}, selected by ${top.count} of ${n} respondents (${spokenPct(top.percent)}).`
    )
  );
  if (second) out.push(obs(`${q(second.label)} came next, selected by ${second.count} respondents (${spokenPct(second.percent)}).`));
  const last = sorted[sorted.length - 1];
  if (sorted.length >= 3 && last.count < second.count) {
    out.push(obs(`${q(last.label)} was selected least often (${last.count} respondent${last.count === 1 ? "" : "s"}, ${spokenPct(last.percent)}).`));
  }
  out.push(obs(`Respondents could choose more than one option, so the percentages add up to more than 100%.`));
  out.push(interp(`These results suggest that ${q(top.label)} is especially popular among our respondents.`));
  return out;
}

function numericStatements(qs: QuestionSummary): Stmt[] {
  const s = qs.numeric;
  if (!s || s.n === 0) return [];
  const out: Stmt[] = [
    obs(`According to our survey results, the average answer to ${q(qs.header)} was ${spokenNum(s.mean)}, and the median was ${spokenNum(s.median)}.`),
    obs(`Answers ranged from ${spokenNum(s.min)} to ${spokenNum(s.max)}.`),
  ];
  if (s.mean > s.median) out.push(interp(`The average is higher than the median, which suggests that a few respondents gave higher answers than most.`));
  else if (s.mean < s.median) out.push(interp(`The average is lower than the median, which suggests that a few respondents gave lower answers than most.`));
  else out.push(interp(`The average and the median are the same, so the answers were spread evenly around the middle.`));
  return out;
}

function openStatements(qs: QuestionSummary): Stmt[] {
  const responses = qs.responses ?? [];
  if (responses.length === 0) return [];
  const out: Stmt[] = [obs(`${qs.valid} of our ${qs.respondents} respondents wrote an answer to ${q(qs.header)}.`)];
  for (const r of responses.slice(0, 2)) out.push(obs(`One respondent wrote: ${q(r)}`));
  out.push(interp(`These comments add personal voices to our numbers and can make the presentation more memorable.`));
  return out;
}

export function questionStatements(qs: QuestionSummary): Stmt[] {
  if (qs.type === "ordinal") return scaleStatements(qs);
  if (qs.type === "multiple_choice") return multipleStatements(qs);
  if (qs.type === "numeric") return numericStatements(qs);
  if (qs.type === "open_ended") return openStatements(qs);
  return categoricalStatements(qs);
}

// ── B. What we can say: a comparison ──────────────────────────────────────────

interface Row {
  g: GroupSummary;
  count: number;
  percent: number;
}

function rowsFor(c: ComparisonSummary, labels: string[]): Row[] {
  return c.groups
    .filter((g) => g.valid > 0)
    .map((g) => {
      const count = (g.options ?? []).filter((o) => labels.includes(o.label)).reduce((s, o) => s + o.count, 0);
      return { g, count, percent: share(count, g.valid) };
    });
}

function ranked(rows: Row[]): { hi: Row; lo: Row; gap: number } {
  const sorted = [...rows].sort((a, b) => b.percent - a.percent);
  const hi = sorted[0];
  const lo = sorted[sorted.length - 1];
  return { hi, lo, gap: Math.round((hi.percent - lo.percent) * 10) / 10 };
}

function compareSentence(rows: Row[], what: string): string {
  if (rows.length === 2) {
    const [a, b] = rows;
    return `According to our survey results, ${spokenPct(a.percent)} of ${groupPhrase(a.g.label)} ${what}, compared with ${spokenPct(b.percent)} of ${groupPhrase(b.g.label)}.`;
  }
  return `According to our survey results, the share who ${what} was ${joinAnd(rows.map((r) => `${spokenPct(r.percent)} among ${groupPhrase(r.g.label)}`))}.`;
}

function comparisonStatements(c: ComparisonSummary): Stmt[] {
  const out: Stmt[] = [];
  const groups = c.groups.filter((g) => g.valid > 0);
  if (groups.length < 2) return out;

  // Numeric target: compare averages.
  if (!groups[0].options) {
    const withNums = groups.filter((g) => g.numeric && g.numeric.n > 0);
    if (withNums.length < 2) return out;
    const sorted = [...withNums].sort((a, b) => b.numeric!.mean - a.numeric!.mean);
    const hi = sorted[0];
    const lo = sorted[sorted.length - 1];
    out.push(
      obs(
        `According to our survey results, the average answer to ${q(c.targetHeader)} was ${joinAnd(withNums.map((g) => `${spokenNum(g.numeric!.mean)} for ${groupPhrase(g.label)}`))}.`
      )
    );
    if (hi.numeric!.mean !== lo.numeric!.mean) {
      out.push(obs(`The average was highest among ${groupPhrase(hi.label)} and lowest among ${groupPhrase(lo.label)} in our survey.`));
      out.push(interp(`One possible explanation is that ${groupPhrase(hi.label)} and ${groupPhrase(lo.label)} have different routines or priorities.`));
    } else {
      out.push(obs(`The averages were the same in every group, which is an interesting similarity.`));
    }
    return out;
  }

  const labels = groups[0].options!.map((o) => o.label);
  const total = (label: string) => groups.reduce((s, g) => s + (g.options?.find((o) => o.label === label)?.count ?? 0), 0);

  // Main focus: the upper end of a scale, or the most common answer overall.
  let focusLabels: string[];
  let focusWhat: string;
  let focusName: string;
  if (c.targetType === "ordinal" && labels.length >= 3) {
    focusLabels = scaleHalves(labels).upper;
    focusName = `${c.targetScaleKind === "ranges" ? "the higher ranges" : "the upper end of the scale"} (${joinAnd(focusLabels.map(q))})`;
    focusWhat = `chose ${focusName}`;
  } else {
    const top = [...labels].sort((a, b) => total(b) - total(a))[0];
    focusLabels = [top];
    focusName = q(top);
    focusWhat = c.multiple ? `selected ${q(top)}` : `answered ${q(top)}`;
  }
  // "Choosing the higher ranges (…)" / "Answering "Yes"" — always singular, so "was" is correct.
  const focusAction = focusWhat.replace(/^(chose|answered|selected)/, (v) => ({ chose: "choosing", answered: "answering", selected: "selecting" })[v] ?? v);
  const focus = rowsFor(c, focusLabels);
  const { hi, lo, gap } = ranked(focus);
  out.push(obs(compareSentence(focus, focusWhat)));
  if (gap === 0) {
    out.push(obs(`${capitalize(focusAction)} was equally common in every group — an interesting similarity.`));
  } else {
    out.push(
      obs(`${capitalize(focusAction)} was ${gap < 5 ? "slightly " : ""}more common among ${groupPhrase(hi.g.label)} than among ${groupPhrase(lo.g.label)} in our survey.`)
    );
  }

  // Biggest difference and closest similarity among the individual answers.
  const perLabel = labels
    .filter((l) => total(l) > 0 && !(focusLabels.length === 1 && focusLabels[0] === l))
    .map((l) => ({ label: l, rows: rowsFor(c, [l]), ...ranked(rowsFor(c, [l])) }));
  const biggest = [...perLabel].sort((a, b) => b.gap - a.gap)[0];
  if (biggest && biggest.gap > gap) {
    out.push(
      obs(
        `In comparison, the biggest difference was for ${q(biggest.label)}: ${spokenPct(biggest.hi.percent)} of ${groupPhrase(biggest.hi.g.label)} compared with ${spokenPct(biggest.lo.percent)} of ${groupPhrase(biggest.lo.g.label)}.`
      )
    );
  }
  const closest = [...perLabel].sort((a, b) => a.gap - b.gap)[0];
  if (closest && closest !== biggest && closest.gap < 5) {
    out.push(
      obs(`On the other hand, the groups were similar for ${q(closest.label)} (${joinAnd(closest.rows.map((r) => spokenPct(r.percent)))}).`)
    );
  }

  if (gap > 0) {
    out.push(
      interp(
        `These results suggest that, among the people we surveyed, ${groupPhrase(hi.g.label)} were more likely to ${focusWhat.replace(/^(chose|answered|selected)/, (v) => ({ chose: "choose", answered: "answer", selected: "select" })[v] ?? v)} than ${groupPhrase(lo.g.label)}.`
      )
    );
    out.push(interp(`One possible explanation is that ${groupPhrase(hi.g.label)} and ${groupPhrase(lo.g.label)} have different daily routines or interests.`));
  } else {
    out.push(interp(`These results suggest that this answer does not depend much on the group among our respondents.`));
  }
  return out;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function findingStatements(f: CoachFindingInput, ctx: CoachContext, words: Set<string>): Stmt[] {
  const out = f.question ? questionStatements(f.question) : f.comparison ? comparisonStatements(f.comparison) : [];
  const texts = f.question ? [f.question.header] : f.comparison ? [f.comparison.groupHeader, f.comparison.targetHeader] : [];
  // One link to the research, when the finding is about the same things.
  if (f.comparison && ctx.hypothesis && relevance(texts.concat(f.comparison.groups.map((g) => g.label)), contextKeywords({ topic: "", researchQuestion: "", hypothesis: ctx.hypothesis })) > 0) {
    out.push(interp(`We can compare this result with our hypothesis: ${q(ctx.hypothesis)}`));
  } else if (ctx.researchQuestion && relevance(texts, words) > 0) {
    out.push(interp(`This result helps answer our research question: ${q(ctx.researchQuestion)}`));
  }
  return out;
}

// ── A. Recommended findings ───────────────────────────────────────────────────

function keyEvidence(qs: QuestionSummary): string {
  const n = qs.valid;
  if (qs.type === "open_ended") return `${n} written answers`;
  if (qs.type === "numeric" && qs.numeric) {
    return `Average ${spokenNum(qs.numeric.mean)}, from ${spokenNum(qs.numeric.min)} to ${spokenNum(qs.numeric.max)}`;
  }
  const options = qs.options ?? [];
  if (qs.type === "ordinal" && options.length >= 3) {
    const { upper } = scaleHalves(options);
    const up = upper.reduce((s, o) => s + o.count, 0);
    return `${joinAnd(upper.map((o) => q(o.label)))}: ${up} of ${n} (${pct(share(up, n))})`;
  }
  const top = byCount(options)[0];
  return top ? `${q(top.label)}: ${top.count} of ${n} (${pct(top.percent)})` : `${n} answers`;
}

function recommendationReason(qs: QuestionSummary, relevant: boolean): string {
  const lead = relevant ? "Connects to your research question. " : "";
  if (isProfile(qs.header)) return `${lead}Tells your audience who answered the survey.`;
  const options = byCount(qs.options ?? []);
  let body: string;
  switch (qs.type) {
    case "ordinal":
      body =
        qs.scaleKind === "ranges"
          ? "Shows how answers were spread across the ranges — easy to show as a chart."
          : "Shows how our respondents feel on this scale — easy to show as a chart.";
      break;
    case "multiple_choice":
      body = "Shows which options were most popular (respondents could choose more than one).";
      break;
    case "numeric":
      body = "Gives a typical value and the range of answers.";
      break;
    case "open_ended":
      body = "Real comments from respondents make the presentation more personal.";
      break;
    default:
      if (options.length > 1 && options[0].count === options[1].count) body = "Several answers were equally popular — a mix of views is a finding too.";
      else if (options[0] && options[0].percent > 50) body = "More than half gave the same answer, which is easy for the audience to remember.";
      else body = "Shows the most popular answer and how the others compare.";
  }
  return lead + body;
}

// ── C. Suggested comparisons ──────────────────────────────────────────────────

function suggestComparisons(req: CoachRequest, words: Set<string>): RawCoachResponse["suggestedComparisons"] {
  const selectedCmp = new Set<string>();
  for (const f of req.findings) {
    if (f.ref.kind !== "comparison") continue;
    selectedCmp.add(`${f.ref.group}→${f.ref.target}`);
    selectedCmp.add(`${f.ref.target}→${f.ref.group}`); // the reverse adds little
  }
  const selectedQuestions = new Set(req.findings.filter((f) => f.ref.kind === "individual").map((f) => (f.ref.kind === "individual" ? f.ref.question : "")));

  const groupCandidates = req.questions.filter((g) => {
    if (!g.groupable) return false;
    const used = (g.options ?? []).filter((o) => o.count > 0).length;
    return used >= 2 && used <= 5;
  });

  const scored: { g: QuestionSummary; t: QuestionSummary; score: number }[] = [];
  for (const g of groupCandidates) {
    const gProfile = isProfile(g.header);
    const gRel = questionRelevance(g, words);
    if (!gProfile && gRel === 0) continue; // grouping by an unrelated opinion question is rarely meaningful
    for (const t of req.questions) {
      if (t.id === g.id || t.type === "open_ended" || t.valid === 0) continue;
      if (selectedCmp.has(`${g.header}→${t.header}`)) continue;
      if (isProfile(t.header)) continue; // background questions work better as groups than as results
      const tRel = questionRelevance(t, words);
      const tSelected = selectedQuestions.has(t.header);
      if (tRel === 0 && !tSelected) continue;
      if (!gProfile && tRel === 0) continue; // two opinion questions: only when both relate to the research question
      scored.push({ g, t, score: tRel * 3 + gRel * 2 + (tSelected ? 2 : 0) + (gProfile ? 1 : 0) });
    }
  }
  scored.sort((a, b) => b.score - a.score);

  const out: RawCoachResponse["suggestedComparisons"] = [];
  const usedTargets = new Set<string>();
  for (const { g, t } of scored) {
    if (out.length >= 3) break;
    if (usedTargets.has(t.id)) continue;
    usedTargets.add(t.id);
    const groups = (g.options ?? []).filter((o) => o.count > 0).map((o) => o.label);
    out.push({
      groupQuestionId: g.id,
      targetQuestionId: t.id,
      reason: `${
        groups.length <= 3
          ? `See how ${joinAnd(groups.map((l) => groupPhrase(l)))} answered ${q(t.header)}.`
          : `See how answers to ${q(t.header)} compare across the answers to ${q(g.header)}.`
      } A difference and a similarity are both worth reporting.`,
    });
  }
  return out;
}

// ── D. Story ──────────────────────────────────────────────────────────────────

type Role = "profile" | "main" | "supporting" | "comparison" | "voices";
const ROLE_ORDER: Role[] = ["profile", "main", "supporting", "comparison", "voices"];
const ROLE_TEXT: Record<Role, { role: string; note: string }> = {
  profile: { role: "Introduce our respondents", note: "Start by telling the audience who answered the survey." },
  main: { role: "Main result", note: "Give the key numbers first, then say what they suggest." },
  supporting: { role: "Supporting result", note: "Add detail that builds on the main result." },
  comparison: { role: "Comparing groups", note: 'Show how the groups answered, using "In comparison with …".' },
  voices: { role: "Respondents' own words", note: "Quote one or two comments to bring the numbers to life." },
};

function buildStory(req: CoachRequest, words: Set<string>, recommended: string[]): RawCoachResponse["story"] {
  const items: { itemId: string; title: string; role: Role }[] = [];
  const classify = (header: string, type: string, rel: number): Role =>
    type === "open_ended" ? "voices" : isProfile(header) ? "profile" : rel > 0 ? "main" : "supporting";

  if (req.findings.length > 0) {
    for (const f of req.findings) {
      if (f.comparison) items.push({ itemId: f.key, title: f.title, role: "comparison" });
      else if (f.question) items.push({ itemId: f.key, title: f.title, role: classify(f.question.header, f.question.type, questionRelevance(f.question, words)) });
    }
  } else {
    for (const id of recommended.slice(0, 4)) {
      const qs = req.questions.find((x) => x.id === id);
      if (qs) items.push({ itemId: qs.id, title: qs.header, role: classify(qs.header, qs.type, questionRelevance(qs, words)) });
    }
  }
  // With no research question nothing is "main": promote the first non-profile result.
  if (!items.some((i) => i.role === "main")) {
    const first = items.find((i) => i.role === "supporting");
    if (first) first.role = "main";
  }
  items.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

  const steps = items.map((i, k) => ({
    itemId: i.itemId,
    role: ROLE_TEXT[i.role].role,
    note: ROLE_TEXT[i.role].note + (k === items.length - 1 ? ' Then finish with "Overall, we found that …".' : ""),
  }));
  const mains = items.filter((i) => i.role === "main").map((i) => q(i.title));
  const answer = req.context.researchQuestion ? `answer your research question, ${q(req.context.researchQuestion)}` : "sum up what you found";
  const summary =
    items.length === 0
      ? "Add a few results from the Data Explorer, then ask the coach again for a suggested order."
      : `${items.some((i) => i.role === "profile") ? "Begin by introducing who answered, then present" : "Begin with"} ${
          mains.length ? joinAnd(mains) : "your first result"
        }, add the supporting results, and finish by using the numbers to ${answer}.`;
  return { summary, steps };
}

// ── Whole response ────────────────────────────────────────────────────────────

export function mockCoachResponse(req: CoachRequest): RawCoachResponse {
  const words = contextKeywords(req.context);
  const selectedHeaders = new Set(req.findings.map((f) => (f.ref.kind === "individual" ? f.ref.question : "")));

  const typeScore: Record<string, number> = { ordinal: 3, single_choice: 3, multiple_choice: 3, numeric: 2, open_ended: 1 };
  const ranked = req.questions
    .filter((x) => x.valid > 0)
    .map((x) => {
      const rel = questionRelevance(x, words);
      return { x, rel, score: rel * 10 + (selectedHeaders.has(x.header) ? 4 : 0) + (typeScore[x.type] ?? 0) + (isProfile(x.header) ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || a.x.id.localeCompare(b.x.id, undefined, { numeric: true }));
  const recommended = ranked.slice(0, Math.max(6, selectedHeaders.size));

  const k = req.findings.length;
  return {
    overview:
      k === 0
        ? "You have not selected any results yet. The coach recommends some below — add the ones you like, then ask again for talking points."
        : `You have ${k} selected result${k === 1 ? "" : "s"}, and each one gives you several things to say. Start with the numbers, then add what they might mean.`,
    recommendedFindings: recommended.map(({ x, rel }) => ({
      questionId: x.id,
      reason: recommendationReason(x, rel > 0),
      keyEvidence: keyEvidence(x),
    })),
    whatWeCanSay: req.findings.map((f) => ({ findingKey: f.key, statements: findingStatements(f, req.context, words) })),
    suggestedComparisons: suggestComparisons(req, words),
    story: buildStory(
      req,
      words,
      recommended.map((r) => r.x.id)
    ),
  };
}
