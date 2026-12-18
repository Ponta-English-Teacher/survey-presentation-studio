/**
 * Presentation Studio: the slide deck.
 *
 * Pure functions only (no network, no AI). The deck is built from the AI
 * Presentation Support results the student already has: checked evidence,
 * the student's own narration, and real graphs drawn from the survey data.
 * Every comparison the student chose gets a slide, even if the AI did not
 * discuss it (its bullets are calculated by the app).
 *
 * Adapted from the Stage 5 Presentation Studio of the Research Start App
 * (levels, limits, edit and navigation helpers).
 */
import type { SurveyDataset } from "../engine";
import { describeQuestion } from "../engine";
import { pct, num } from "../explorer/findings";
import { scaleHalves } from "../presentation-coach/evidence";
import type { ResearchContext } from "../research-context";
import {
  answerGroups,
  computeComparison,
  pairKey,
  type ChosenComparison,
  type DisplaySetting,
  type GroupSpec,
} from "../advice/comparisons";
import type { AdviceFinding, AdviceResult } from "../advice/types";
import type { NarrationWork } from "../advice/narration";
import { buildConclusion, type Conclusion } from "./conclusion";
import { normalizeLang, type LangData } from "./language";
import {
  DEFAULT_DURATION,
  isDuration,
  rankFinding,
  selectForDuration,
  type Duration,
  type FindingCandidate,
} from "./duration";

export const SCHEMA = 1;
export const LEVELS = {
  A2: "A2 — Basic English",
  B1: "B1 — Intermediate English",
  B2: "B2 — Upper-intermediate English",
  C1: "C1 — Advanced English",
} as const;
export type Level = keyof typeof LEVELS;
export const DEFAULT_LEVEL: Level = "B1";
export const LIMITS = {
  slides: 40,
  title: 200,
  bullets: 12,
  bullet: 400,
  narration: 3000,
  subtitle: 300,
  presenter: 200,
  date: 100,
};

export type GraphRef =
  | { kind: "question"; header: string }
  | {
      kind: "comparison";
      groupHeader: string;
      targetHeader: string;
      groups: GroupSpec[];
    };

export interface Slide {
  id: string;
  title: string;
  bullets: string[];
  narration: string;
  graph: GraphRef | null;
  /** "title": the opening slide (title, subtitle, presenters, date). Other slides omit it. */
  layout?: "title";
  subtitle?: string;
  presenter?: string;
  date?: string;
}

/** What the students chose before the narration was made: length and English level. */
export interface DeckPlan {
  duration: Duration;
  level: Level;
  /** Findings / comparisons left out to fit the length (titles). */
  omitted: string[];
  /** The length the slides were chosen for when they were built. */
  slidesFor?: Duration;
}

export interface Deck {
  schema: number;
  /** The narration level last applied with "Adjust narration" (null: as built). */
  level: Level | null;
  /** The advice the deck was built from (to notice newer advice). */
  adviceGeneratedAt: string;
  builtAt: string;
  updatedAt: string;
  slides: Slide[];
  /** Slide/narration language and Japanese versions (absent: English only). */
  lang?: LangData;
  /** Target length and level (absent: slides built before this setting). */
  plan?: DeckPlan;
}

export const validLevel = (v: unknown): Level =>
  typeof v === "string" && v in LEVELS ? (v as Level) : DEFAULT_LEVEL;

let counter = 0;
export function newSlideId(): string {
  counter = (counter + 1) % 1e6;
  return `s${Date.now().toString(36)}${counter.toString(36)}`;
}

export const emptySlide = (): Slide => ({
  id: newSlideId(),
  title: "",
  bullets: [],
  narration: "",
  graph: null,
});

const clip = (s: unknown, max: number) =>
  typeof s === "string" ? s.slice(0, max) : "";

// ── Building ─────────────────────────────────────────────────────────────────

function graphFromId(
  dataset: SurveyDataset,
  advice: AdviceResult,
  id: string,
): GraphRef | null {
  const c = advice.comparisons.find((x) => x.id === id);
  if (c)
    return {
      kind: "comparison",
      groupHeader: c.groupHeader,
      targetHeader: c.targetHeader,
      groups: c.groups,
    };
  const q = dataset.questions.find((x) => x.id === id);
  return q && q.type !== "open_ended" && q.type !== "metadata"
    ? { kind: "question", header: q.header }
    : null;
}

const samePair = (g: GraphRef | null, c: ChosenComparison) =>
  !!g &&
  g.kind === "comparison" &&
  g.groupHeader === c.groupHeader &&
  g.targetHeader === c.targetHeader;

/** Short, exact bullets for a comparison, calculated from the survey data (for chosen comparisons the AI did not discuss). */
export function comparisonBullets(
  dataset: SurveyDataset,
  c: ChosenComparison,
  display?: DisplaySetting,
): string[] {
  const groups = answerGroups(dataset, c.groupHeader);
  const cmp = groups && computeComparison(dataset, { ...c, groups });
  if (!cmp) return [];
  return cmp.groups.slice(0, LIMITS.bullets).map((g) => {
    const s = g.analysis.stats;
    const n = g.analysis.basis.valid;
    const head = `${g.label} (n = ${n})`;
    if (s.kind === "categorical" || s.kind === "multiple") {
      const labels = s.options.map((o) => o.label);
      const count = (set: string[]) =>
        s.options
          .filter((o) => set.includes(o.label))
          .reduce((t, o) => t + o.count, 0);
      const share = (k: number) =>
        `${k} of ${n} (${pct(n > 0 ? (k / n) * 100 : 0)})`;
      if (s.kind === "categorical" && s.ordered && labels.length >= 3) {
        const h = scaleHalves(labels);
        const numeric = !!cmp.target.numericCoded;
        const words = labels.length === 5 && display?.combine && numeric;
        const hi = words
          ? `positive (${h.upper.join("+")})`
          : numeric
            ? `rated ${h.upper.join(" or ")}`
            : h.upper.join(" or ");
        const lo = words
          ? `negative (${h.lower.join("+")})`
          : numeric
            ? `rated ${h.lower.join(" or ")}`
            : h.lower.join(" or ");
        return `${head}: ${hi} ${share(count(h.upper))}; ${lo} ${share(count(h.lower))}`;
      }
      const top = [...s.options].sort((a, b) => b.count - a.count)[0];
      return top
        ? `${head}: most chose "${top.label}", ${share(top.count)}`
        : `${head}: no answers`;
    }
    if (s.kind === "numeric" && s.summary)
      return `${head}: average ${num(s.summary.mean)}`;
    return `${head}`;
  });
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const asTitle = (t: string) =>
  cap(
    t
      .trim()
      .replace(/\s+/g, " ")
      .replace(/[.。]+$/, ""),
  ).slice(0, LIMITS.title);

/**
 * A meaningful title for the opening slide, without AI: the research topic,
 * else the research question, else the main finding (the AI's headline).
 * The subtitle adds the research question or the main finding.
 */
export function titleText(
  topic: string | undefined,
  rq: string | undefined,
  findingTitles: string[],
): { title: string; subtitle: string } {
  const t = topic?.trim();
  const q = rq?.trim();
  const [first, second] = findingTitles.map((f) => f.trim()).filter(Boolean);
  const sub = (x: string | undefined) =>
    x ? asTitle(x).slice(0, LIMITS.subtitle) : "";
  if (t) return { title: asTitle(t), subtitle: sub(q || first) };
  if (q) return { title: asTitle(q), subtitle: sub(first) };
  if (first) return { title: asTitle(first), subtitle: sub(second) };
  return { title: "Findings from Our Survey", subtitle: "" };
}

export interface BuildInput {
  dataset: SurveyDataset;
  advice: AdviceResult;
  researchContext: ResearchContext;
  narrations: Record<string, NarrationWork>;
  chosenComparisons: ChosenComparison[];
  comparisonDisplays: Record<string, DisplaySetting>;
  /** Target length: only the findings that fit get a slide (absent: every finding). */
  duration?: Duration;
  /** English level for the narration, kept with the plan. */
  level?: Level;
  now?: Date;
}

/** Builds the slides from the AI Presentation Support results (no AI request). */
export function buildDeck({
  dataset,
  advice,
  researchContext,
  narrations,
  chosenComparisons,
  comparisonDisplays,
  duration,
  level,
  now = new Date(),
}: BuildInput): Deck {
  const slides: Slide[] = [];
  const add = (s: Omit<Slide, "id">) => slides.push({ id: newSlideId(), ...s });
  const topic = researchContext.topic?.trim();
  const rq = researchContext.researchQuestion?.trim();
  const hyp = researchContext.hypothesis?.trim();

  const { title, subtitle } = titleText(
    topic,
    rq,
    advice.findings.map((f) => f.title),
  );
  add({
    layout: "title",
    title,
    subtitle,
    presenter: "",
    date: "",
    bullets: [],
    narration: "",
    graph: null,
  });
  // The research question and the survey itself (how many people answered).
  const questions = dataset.questions.filter(
    (q) => q.type !== "metadata",
  ).length;
  add({
    title: rq || hyp ? "Our Research Question" : "About Our Survey",
    bullets: [
      ...(rq ? [rq] : []),
      ...(hyp ? [`Hypothesis: ${hyp}`] : []),
      `Our survey: ${dataset.rows.length} respondents answered ${questions} questions`,
    ],
    narration: "",
    graph: null,
  });

  const chosenIds = new Set(
    advice.comparisons
      .filter((c) =>
        chosenComparisons.some(
          (x) =>
            x.groupHeader === c.groupHeader &&
            x.targetHeader === c.targetHeader,
        ),
      )
      .map((c) => c.id),
  );
  const findingGraph = (f: AdviceFinding) => {
    // The main graph: a comparison the student chose, else any comparison, else a question.
    const ids = [
      ...f.graphs.filter((g) => chosenIds.has(g)),
      ...f.graphs.filter((g) => /^C\d+$/.test(g)),
      ...f.graphs,
    ];
    return (
      ids.map((id) => graphFromId(dataset, advice, id)).find(Boolean) ?? null
    );
  };
  const graphs = advice.findings.map(findingGraph);

  // Every chosen comparison gets a slide, even if the AI did not discuss it.
  const extra: ChosenComparison[] = [];
  for (const c of chosenComparisons) {
    const dup = (x: ChosenComparison) =>
      x.groupHeader === c.groupHeader && x.targetHeader === c.targetHeader;
    if (graphs.some((g) => samePair(g, c)) || extra.some(dup)) continue;
    if (answerGroups(dataset, c.groupHeader)) extra.push(c);
  }

  // A target length keeps only the most meaningful findings that fit.
  const candidates: FindingCandidate[] = [
    ...advice.findings.map((f, i) => ({
      kind: "finding" as const,
      index: i,
      title: f.title,
      rank: rankFinding(
        f,
        f.graphs.some((g) => chosenIds.has(g)),
        !!narrations[String(i)]?.narration?.trim(),
      ),
    })),
    ...extra.map((c, i) => ({
      kind: "comparison" as const,
      index: i,
      title: `${c.targetHeader} — by ${c.groupHeader}`,
      rank: 1,
    })),
  ];
  const plan = isDuration(duration)
    ? selectForDuration(candidates, duration)
    : { keep: candidates, omitted: [] };
  const kept = (kind: FindingCandidate["kind"], i: number) =>
    plan.keep.some((c) => c.kind === kind && c.index === i);
  // Short talks show fewer numbers per slide.
  const maxEvidence = duration === 3 ? 3 : 4;

  advice.findings.forEach((f, i) => {
    if (!kept("finding", i)) return;
    const own = narrations[String(i)]?.narration?.trim();
    const bullets = f.evidence.slice(0, maxEvidence);
    if (f.written)
      bullets.push(
        `${f.written.count} of ${f.written.total} written answers: ${f.written.theme}`,
      );
    add({
      title: f.title,
      bullets,
      narration: own || f.whatWeCanSay.map((s) => s.text).join(" "),
      graph: graphs[i],
    });
  });

  extra.forEach((c, i) => {
    if (!kept("comparison", i)) return;
    add({
      title: `${c.targetHeader} — by ${c.groupHeader}`,
      bullets: comparisonBullets(dataset, c, comparisonDisplays[pairKey(c)]),
      narration: "",
      graph: {
        kind: "comparison",
        groupHeader: c.groupHeader,
        targetHeader: c.targetHeader,
        groups: answerGroups(dataset, c.groupHeader)!,
      },
    });
  });

  // Conclusion: answers the research question from the checked findings and chosen comparisons (no AI).
  const conclusion = buildConclusion({
    dataset,
    advice,
    researchContext,
    chosenComparisons,
  });
  add({
    title: "Conclusion",
    bullets: conclusion.bullets,
    narration: conclusion.narration,
    graph: null,
  });

  const at = now.toISOString();
  return normalizeDeck({
    schema: SCHEMA,
    level: null,
    adviceGeneratedAt: advice.generatedAt,
    builtAt: at,
    updatedAt: at,
    slides,
    ...(isDuration(duration)
      ? {
          plan: {
            duration,
            level: validLevel(level),
            omitted: plan.omitted.map((c) => c.title),
            slidesFor: duration,
          },
        }
      : {}),
  })!;
}

/**
 * Decks built before the title-slide update start with a plain slide
 * ("Our Survey Results" / the topic, with "A survey of N respondents").
 * Turns it into a title slide and moves the respondents line to the next
 * slide. Returns the same deck when there is nothing to upgrade.
 */
export function upgradeTitleSlide(
  deck: Deck,
  text: { title: string; subtitle: string },
): Deck {
  const first = deck.slides[0];
  if (!first || first.layout === "title") return deck;
  const oldLine = first.bullets.find((b) =>
    /^A survey of \d+ respondents$/.test(b.trim()),
  );
  if (!oldLine) return deck;
  const n = oldLine.match(/\d+/)![0];
  const generic =
    /^our survey results$/i.test(first.title.trim()) || !first.title.trim();
  const title: Slide = {
    ...first,
    layout: "title",
    title: generic ? text.title : first.title,
    subtitle:
      generic || !first.title.trim()
        ? text.subtitle
        : first.title === text.title
          ? text.subtitle
          : "",
    presenter: "",
    date: "",
    bullets: first.bullets.filter((b) => b !== oldLine),
  };
  const slides = [title, ...deck.slides.slice(1)];
  const second = slides[1];
  if (second && !second.bullets.some((b) => /respondents/.test(b))) {
    slides[1] = {
      ...second,
      bullets: [...second.bullets, `Our survey: ${n} respondents`].slice(
        0,
        LIMITS.bullets,
      ),
    };
  }
  return { ...deck, slides };
}

/**
 * Decks built before the conclusion update end with a "Conclusion" slide that
 * only has the hypothesis verdict (or nothing) and the AI overview as
 * narration. If the students have not changed it, it is replaced with the
 * full conclusion. Edited conclusions are never touched.
 */
export function upgradeConclusion(
  deck: Deck,
  advice: AdviceResult,
  conclusion: Conclusion,
  /** The previous automatic (long) conclusion: an unchanged copy of it is upgraded too. */
  previous?: Conclusion,
): Deck {
  const i = deck.slides.length - 1;
  const last = deck.slides[i];
  if (!last || last.title.trim() !== "Conclusion" || last.graph) return deck;
  const oldNarration = [advice.overview, advice.hypothesis.explanation]
    .filter((t) => t?.trim())
    .join(" ");
  const oldBullets =
    last.bullets.length === 0 ||
    (last.bullets.length === 1 &&
      /^Our hypothesis was [a-z ]+\.$/.test(last.bullets[0]));
  const firstVersion =
    oldBullets && last.narration.trim() === oldNarration.trim();
  const longVersion =
    !!previous &&
    last.bullets.join("\n") === previous.bullets.join("\n") &&
    last.narration.trim() === previous.narration.trim();
  if (!firstVersion && !longVersion) return deck;
  if (
    last.bullets.join("\n") === conclusion.bullets.join("\n") &&
    last.narration === conclusion.narration
  )
    return deck;
  const slides = [...deck.slides];
  slides[i] = {
    ...last,
    bullets: conclusion.bullets,
    narration: conclusion.narration,
  };
  return { ...deck, slides };
}

// ── Checking saved decks ─────────────────────────────────────────────────────

function validGraph(g: unknown): GraphRef | null {
  if (!g || typeof g !== "object") return null;
  const x = g as Record<string, unknown>;
  if (x.kind === "question" && typeof x.header === "string")
    return { kind: "question", header: x.header };
  if (
    x.kind === "comparison" &&
    typeof x.groupHeader === "string" &&
    typeof x.targetHeader === "string" &&
    Array.isArray(x.groups)
  ) {
    const groups = (x.groups as unknown[])
      .filter(
        (s): s is GroupSpec =>
          !!s &&
          typeof (s as GroupSpec).label === "string" &&
          Array.isArray((s as GroupSpec).members),
      )
      .map((s) => ({
        label: s.label,
        members: s.members.filter((m) => typeof m === "string"),
      }));
    return groups.length
      ? {
          kind: "comparison",
          groupHeader: x.groupHeader,
          targetHeader: x.targetHeader,
          groups,
        }
      : null;
  }
  return null;
}

/** A saved deck made safe to use (sizes capped, unknown fields dropped), or null. */
export function normalizeDeck(raw: unknown): Deck | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (!Array.isArray(d.slides)) return null;
  const slides = (d.slides as unknown[])
    .slice(0, LIMITS.slides)
    .map((r): Slide => {
      const s = (r && typeof r === "object" ? r : {}) as Record<
        string,
        unknown
      >;
      return {
        id: typeof s.id === "string" && s.id ? s.id : newSlideId(),
        title: clip(s.title, LIMITS.title),
        bullets: Array.isArray(s.bullets)
          ? s.bullets
              .filter((b): b is string => typeof b === "string")
              .slice(0, LIMITS.bullets)
              .map((b) => b.slice(0, LIMITS.bullet))
          : [],
        narration: clip(s.narration, LIMITS.narration),
        graph: validGraph(s.graph),
        ...(s.layout === "title"
          ? {
              layout: "title" as const,
              subtitle: clip(s.subtitle, LIMITS.subtitle),
              presenter: clip(s.presenter, LIMITS.presenter),
              date: clip(s.date, LIMITS.date),
            }
          : {}),
      };
    });
  return {
    schema: SCHEMA,
    level: d.level == null ? null : validLevel(d.level),
    adviceGeneratedAt:
      typeof d.adviceGeneratedAt === "string" ? d.adviceGeneratedAt : "",
    builtAt: typeof d.builtAt === "string" ? d.builtAt : "",
    updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : "",
    slides,
    ...(d.lang ? { lang: normalizeLang(d.lang) } : {}),
    ...(normalizePlan(d.plan) ? { plan: normalizePlan(d.plan)! } : {}),
  };
}

function normalizePlan(raw: unknown): DeckPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (!isDuration(p.duration)) return null;
  return {
    duration: p.duration,
    level: validLevel(p.level),
    omitted: Array.isArray(p.omitted)
      ? p.omitted
          .filter((t): t is string => typeof t === "string")
          .slice(0, LIMITS.slides)
          .map((t) => t.slice(0, LIMITS.title))
      : [],
    ...(isDuration(p.slidesFor) ? { slidesFor: p.slidesFor } : {}),
  };
}

/** The deck with a new target length / level (the slides are not changed). */
export function withPlan(
  deck: Deck,
  patch: Partial<Pick<DeckPlan, "duration" | "level">>,
): Deck {
  const base: DeckPlan = deck.plan ?? {
    duration: DEFAULT_DURATION,
    level: validLevel(deck.level),
    omitted: [],
  };
  return { ...deck, plan: { ...base, ...patch }, updatedAt: new Date().toISOString() };
}

// ── Editing ──────────────────────────────────────────────────────────────────

const touch = (deck: Deck, slides: Slide[], now = new Date()): Deck => ({
  ...deck,
  slides,
  updatedAt: now.toISOString(),
});

export function editSlide(
  deck: Deck,
  index: number,
  patch: Partial<Omit<Slide, "id">>,
): Deck {
  if (index < 0 || index >= deck.slides.length) return deck;
  const s = deck.slides[index];
  const next: Slide = {
    ...s,
    ...(patch.title !== undefined
      ? { title: patch.title.slice(0, LIMITS.title) }
      : {}),
    ...(patch.bullets !== undefined
      ? {
          bullets: patch.bullets
            .slice(0, LIMITS.bullets)
            .map((b) => b.slice(0, LIMITS.bullet)),
        }
      : {}),
    ...(patch.narration !== undefined
      ? { narration: patch.narration.slice(0, LIMITS.narration) }
      : {}),
    ...(patch.graph !== undefined ? { graph: patch.graph } : {}),
    ...(patch.subtitle !== undefined
      ? { subtitle: patch.subtitle.slice(0, LIMITS.subtitle) }
      : {}),
    ...(patch.presenter !== undefined
      ? { presenter: patch.presenter.slice(0, LIMITS.presenter) }
      : {}),
    ...(patch.date !== undefined
      ? { date: patch.date.slice(0, LIMITS.date) }
      : {}),
  };
  return touch(
    deck,
    deck.slides.map((x, i) => (i === index ? next : x)),
  );
}

/** Adds an empty slide after `index` (or at the end). */
export function addSlide(deck: Deck, index: number): Deck {
  if (deck.slides.length >= LIMITS.slides) return deck;
  const at = Math.min(Math.max(index + 1, 0), deck.slides.length);
  const slides = [...deck.slides];
  slides.splice(at, 0, emptySlide());
  return touch(deck, slides);
}

export function removeSlide(deck: Deck, index: number): Deck {
  if (deck.slides.length <= 1 || index < 0 || index >= deck.slides.length)
    return deck;
  return touch(
    deck,
    deck.slides.filter((_, i) => i !== index),
  );
}

export function moveSlide(deck: Deck, index: number, delta: -1 | 1): Deck {
  const j = index + delta;
  if (index < 0 || j < 0 || j >= deck.slides.length) return deck;
  const slides = [...deck.slides];
  [slides[index], slides[j]] = [slides[j], slides[index]];
  return touch(deck, slides);
}

export const visibleBullets = (s: Slide) =>
  s.bullets.map((b) => b.trim()).filter(Boolean);

/** Next slide index, kept inside the deck. */
export function stepSlide(index: number, delta: number, count: number): number {
  return Math.min(Math.max(index + delta, 0), Math.max(count - 1, 0));
}

/** Text form of bullets for the editor (one per line) and back. */
export const bulletsToText = (b: string[]) => b.join("\n");
export const textToBullets = (t: string) =>
  t.split("\n").slice(0, LIMITS.bullets);
