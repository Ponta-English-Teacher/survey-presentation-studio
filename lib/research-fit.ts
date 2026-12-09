/**
 * Does the research question / hypothesis fit the uploaded survey? (No AI.)
 *
 * A quick word check: the content words of the research question or
 * hypothesis are looked for in the survey's question wording and answer
 * labels. When none of them appears (e.g. a question about "AI tools for
 * English learning" with a survey about impressions of Chinese people), the
 * student is asked to review the research setup. The AI's own verdict
 * "cannot be evaluated" counts too.
 *
 * Surveys written mostly in Japanese cannot be compared word for word with
 * an English research question, so the check then says "unknown" and only
 * the AI's verdict is used.
 */
import type { SurveyDataset } from "./engine";
import type { ResearchContext } from "./research-context";
import type { AdviceResult } from "./advice/types";

export type Fit = "match" | "mismatch" | "unknown";

const STOP = new Set(
  (
    "about above after again against also among answer answers asked because been before being between both cannot could does doing during each from further have having into just like more most much many other ours over same should some such than that their them then there these they this those through very what when where which while whom will with would your yours " +
    "student students survey surveys people person respondent respondents university college question questions research hypothesis relationship relate related relates relation affect affects influence influences whether often tend tends difference differences different compare compared group groups level levels high higher low lower good better"
  ).split(" "),
);

/** Simple stem: lower case, drop common endings ("learning" → "learn", "tools" → "tool", "impressions" → "impression"). */
function stem(w: string): string {
  let s = w.toLowerCase();
  for (const end of ["ings", "ing", "ies", "ied", "ed", "es", "s"]) {
    if (s.length > end.length + 3 && s.endsWith(end)) {
      s = s.slice(0, -end.length) + (end === "ies" || end === "ied" ? "y" : "");
      break;
    }
  }
  return s;
}

/** Content words (Latin letters, 4+ letters, not common words), stemmed. */
export function contentWords(text: string): string[] {
  return [
    ...new Set(
      (text.match(/[A-Za-z][A-Za-z'-]{3,}/g) ?? [])
        .map((w) => w.replace(/'s$/, ""))
        .filter((w) => !STOP.has(w.toLowerCase()))
        .map(stem),
    ),
  ];
}

/** All the words of the survey: question wording and answer labels. */
function surveyWords(dataset: SurveyDataset): {
  words: Set<string>;
  latinShare: number;
} {
  const texts: string[] = [];
  for (const q of dataset.questions) {
    if (q.type === "metadata") continue;
    texts.push(q.header);
    if (q.type !== "open_ended") {
      const values = new Set<string>();
      for (const r of dataset.rows) {
        const v = r[q.header];
        if (typeof v === "string" && v.trim() && values.size < 30)
          values.add(v.trim());
      }
      texts.push(...values);
    }
  }
  const all = texts.join(" ");
  const latin = (all.match(/[A-Za-z]/g) ?? []).length;
  const cjk = (all.match(/[぀-ヿ㐀-鿿]/g) ?? []).length;
  return {
    words: new Set(contentWords(all)),
    latinShare: latin + cjk > 0 ? latin / (latin + cjk) : 0,
  };
}

const shares = (a: string, b: string) =>
  a === b ||
  (a.length >= 5 &&
    b.length >= 5 &&
    (a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5))));

function fitOf(
  text: string | undefined,
  survey: { words: Set<string>; latinShare: number },
): Fit {
  const words = contentWords(text ?? "");
  if (!text?.trim() || words.length === 0 || survey.latinShare < 0.6)
    return "unknown";
  const surveyList = [...survey.words];
  return words.some((w) => surveyList.some((s) => shares(w, s)))
    ? "match"
    : "mismatch";
}

export interface ResearchFit {
  question: Fit;
  hypothesis: Fit;
}

export function researchFit(
  dataset: SurveyDataset,
  ctx: ResearchContext,
  advice?: AdviceResult | null,
): ResearchFit {
  const survey = surveyWords(dataset);
  const question = fitOf(ctx.researchQuestion, survey);
  let hypothesis = fitOf(ctx.hypothesis, survey);
  if (
    ctx.hypothesis?.trim() &&
    advice?.hypothesis.verdict === "cannot be evaluated"
  )
    hypothesis = "mismatch";
  return { question, hypothesis };
}

/** The hypothesis verdict to present: "cannot be evaluated" when the hypothesis does not fit the survey. */
export function presentedVerdict(
  advice: AdviceResult,
  fit: ResearchFit,
): AdviceResult["hypothesis"]["verdict"] {
  return fit.hypothesis === "mismatch"
    ? "cannot be evaluated"
    : advice.hypothesis.verdict;
}
