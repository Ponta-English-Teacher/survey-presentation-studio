"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import AccessCodeForm from "@/components/AccessCodeForm";
import { SlideView } from "@/components/studio/SlideView";
import { DisplayControls } from "@/components/explorer/ExplorerTabs";
import {
  canCombine,
  DEFAULT_DISPLAY,
} from "@/components/explorer/ComparisonView";
import {
  answerGroups,
  computeComparison,
  pairKey,
} from "@/lib/advice/comparisons";
import {
  addSlide,
  buildDeck,
  bulletsToText,
  editSlide,
  LEVELS,
  LIMITS,
  moveSlide,
  removeSlide,
  stepSlide,
  textToBullets,
  titleText,
  upgradeConclusion,
  upgradeTitleSlide,
  validLevel,
  type Deck,
  type GraphRef,
  type Level,
} from "@/lib/studio/deck";
import type { LevelResult } from "@/lib/studio/level";
import { deckGammaPrompt, type DeckPrompt } from "@/lib/studio/gamma";
import { buildConclusion, conclusionV1 } from "@/lib/studio/conclusion";
import ResearchFitWarning from "@/components/ResearchFitWarning";
import { CopyButton } from "@/components/advice/AdviceView";
import { LanguagePanel } from "@/components/studio/LanguagePanel";
import { NarrationText } from "@/components/studio/NarrationText";
import {
  applyEnglishLevel,
  cachedEnglish,
  carryLang,
  editJaNarration,
  editJaText,
  jaNarration,
  jaText,
  langOf,
  slideStrings,
} from "@/lib/studio/language";
import { graphLabels } from "@/lib/studio/graphLabels";
import { missingJapanese, usesPlaceholders } from "@/lib/studio/pending";
import {
  DurationLevelPicker,
  TimingPanel,
} from "@/components/studio/TimingPanel";
import {
  DEFAULT_DURATION,
  slideTargets,
  wordCount,
  type Duration,
} from "@/lib/studio/duration";

const inputClass =
  "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-300";
const smallBtn =
  "text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-30";

export default function StudioPage() {
  const s = useSession();
  const { dataset, advice, presentation: deck, setPresentation } = s;
  const [index, setIndex] = useState(0);
  const [showNarration, setShowNarration] = useState(true);
  const [presenting, setPresenting] = useState(false);
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  // Chosen before the slides are built (the deck keeps them afterwards).
  const [duration, setDuration] = useState<Duration>(DEFAULT_DURATION);
  const [level, setLevel] = useState<Level>("B1");

  // The newest deck, for answers that arrive after the student kept editing.
  const latest = useRef(deck);
  latest.current = deck;

  const build = useCallback((d: Duration, l: Level) => {
    if (!dataset || !advice) return;
    setPresentation(
      carryLang(
        latest.current,
        buildDeck({
          dataset,
          advice,
          researchContext: s.researchContext,
          narrations: s.narrations,
          chosenComparisons: s.chosenComparisons,
          comparisonDisplays: s.comparisonDisplays,
          duration: d,
          level: l,
        }),
      ),
    );
    setIndex(0);
    setConfirmRebuild(false);
  }, [
    dataset,
    advice,
    s.researchContext,
    s.narrations,
    s.chosenComparisons,
    s.comparisonDisplays,
    setPresentation,
  ]);

  // Slides built before the title-slide update get a meaningful title slide (no AI).
  useEffect(() => {
    if (!deck || !advice) return;
    const up = upgradeTitleSlide(
      deck,
      titleText(
        s.researchContext.topic,
        s.researchContext.researchQuestion,
        advice.findings.map((f) => f.title),
      ),
    );
    const done = dataset
      ? upgradeConclusion(
          up,
          advice,
          buildConclusion({
            dataset,
            advice,
            researchContext: s.researchContext,
            chosenComparisons: s.chosenComparisons,
          }),
          conclusionV1({
            dataset,
            advice,
            researchContext: s.researchContext,
            chosenComparisons: s.chosenComparisons,
          }),
        )
      : up;
    if (done !== deck) setPresentation(done);
  }, [
    deck,
    advice,
    dataset,
    s.researchContext,
    s.chosenComparisons,
    setPresentation,
  ]);

  if (!dataset) {
    return (
      <Centered>
        No survey data found.{" "}
        <Link href="/" className="text-blue-600 underline">
          Upload a CSV first.
        </Link>
      </Centered>
    );
  }
  if (!advice) {
    return (
      <Centered>
        The Presentation Studio builds slides from your AI Presentation Advice.{" "}
        <Link href="/coach" className="text-blue-600 underline">
          Get advice first.
        </Link>
      </Centered>
    );
  }

  if (!deck) {
    return (
      <main className="min-h-screen bg-gray-50">
        <div className="max-w-3xl mx-auto px-4 py-12 space-y-6">
          <Header />
          <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-4">
            <p className="text-sm text-gray-700">
              Your slides will be made from your AI Presentation Advice: one
              slide for each finding, with its checked numbers, a real graph
              from your survey (with the graph type you chose), and your own
              narration if you wrote one. Every comparison you chose for the AI
              gets a slide too.
            </p>
            <p className="text-sm text-gray-700">
              First choose how long your presentation is and the English level
              of your narration. The length decides how many findings get a
              slide (the most meaningful ones first: the comparisons you chose
              and the findings you wrote narration for).
            </p>
            <DurationLevelPicker
              duration={duration}
              level={level}
              onDuration={setDuration}
              onLevel={setLevel}
            />
            <p className="text-sm text-gray-500">
              Building the slides does not use the AI. Afterwards, “Generate
              narration” can write the narration for your length and level. You
              can change everything.
            </p>
            <button
              type="button"
              onClick={() => build(duration, level)}
              className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-blue-700"
            >
              Build my slides
            </button>
          </div>
        </div>
      </main>
    );
  }

  const i = Math.min(index, deck.slides.length - 1);
  const slide = deck.slides[i];
  const outdated = deck.adviceGeneratedAt !== advice.generatedAt;
  const update = (d: Deck) => setPresentation(d);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Header />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={showNarration}
                onChange={(e) => setShowNarration(e.target.checked)}
              />
              Show narration
            </label>
            <button
              type="button"
              onClick={() => setPresenting(true)}
              className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-lg hover:bg-blue-700"
            >
              ▶ Present
            </button>
          </div>
        </div>

        <ResearchFitWarning />

        {outdated && (
          <div className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-4 py-3">
            You have newer AI advice than these slides. Rebuild to use it (your
            slide edits will be replaced).
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
          {/* Slide list */}
          <aside className="space-y-2">
            <ol className="space-y-1.5">
              {deck.slides.map((sl, n) => (
                <li key={sl.id}>
                  <button
                    type="button"
                    onClick={() => setIndex(n)}
                    className={`w-full text-left text-sm rounded-lg border px-3 py-2 ${n === i ? "border-blue-400 bg-blue-50 text-blue-900" : "border-gray-200 bg-white text-gray-700 hover:border-blue-200"}`}
                  >
                    <span className="text-gray-400 tabular-nums mr-1.5">
                      {n + 1}.
                    </span>
                    {sl.title.trim() || (
                      <span className="text-gray-400">(No title)</span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className={smallBtn}
                disabled={i === 0}
                onClick={() => {
                  update(moveSlide(deck, i, -1));
                  setIndex(i - 1);
                }}
              >
                ↑ Move up
              </button>
              <button
                type="button"
                className={smallBtn}
                disabled={i === deck.slides.length - 1}
                onClick={() => {
                  update(moveSlide(deck, i, 1));
                  setIndex(i + 1);
                }}
              >
                ↓ Move down
              </button>
              <button
                type="button"
                className={smallBtn}
                disabled={deck.slides.length >= LIMITS.slides}
                onClick={() => {
                  update(addSlide(deck, i));
                  setIndex(i + 1);
                }}
              >
                + Add slide
              </button>
              <button
                type="button"
                className={`${smallBtn} hover:text-red-600`}
                disabled={deck.slides.length <= 1}
                onClick={() => {
                  update(removeSlide(deck, i));
                  setIndex(Math.max(0, i - 1));
                }}
              >
                Remove slide
              </button>
            </div>
            <div className="pt-2">
              {confirmRebuild ? (
                <div className="space-y-1.5 text-xs text-gray-600">
                  <p>
                    Replace all slides with new ones from your AI advice? Your
                    edits will be lost (save your project first if you want to
                    keep them).
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      className={`${smallBtn} text-red-700 border-red-200`}
                      onClick={() =>
                        build(
                          deck.plan?.duration ?? DEFAULT_DURATION,
                          deck.plan?.level ?? validLevel(deck.level),
                        )
                      }
                    >
                      Yes, rebuild
                    </button>
                    <button
                      type="button"
                      className={smallBtn}
                      onClick={() => setConfirmRebuild(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={smallBtn}
                  onClick={() => setConfirmRebuild(true)}
                >
                  Rebuild from AI advice
                </button>
              )}
            </div>
          </aside>

          {/* Current slide */}
          <section className="space-y-4 min-w-0">
            <LanguagePanel
              dataset={dataset}
              deck={deck}
              latest={latest}
              onChange={update}
            />
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                className={smallBtn}
                disabled={i === 0}
                onClick={() => setIndex(stepSlide(i, -1, deck.slides.length))}
              >
                ← Previous
              </button>
              <span className="text-sm text-gray-500 tabular-nums">
                Slide {i + 1} of {deck.slides.length}
              </span>
              <button
                type="button"
                className={smallBtn}
                disabled={i === deck.slides.length - 1}
                onClick={() => setIndex(stepSlide(i, 1, deck.slides.length))}
              >
                Next →
              </button>
            </div>
            <div className="aspect-video border border-gray-200 rounded-xl overflow-hidden shadow-sm bg-white">
              <SlideView
                slide={slide}
                index={i}
                count={deck.slides.length}
                dataset={dataset}
                lang={langOf(deck)}
              />
            </div>
            {showNarration && (
              <div className="bg-white border border-gray-200 rounded-xl px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 mb-1">
                  Narration
                </p>
                <div className="text-[15px] text-gray-800 leading-relaxed">
                  <NarrationText slide={slide} lang={langOf(deck)} />
                </div>
              </div>
            )}

            <TimingPanel
              deck={deck}
              latest={latest}
              onChange={update}
              onRebuild={build}
            />
            <SlideEditor
              key={slide.id}
              deck={deck}
              index={i}
              onChange={update}
            />
            {langOf(deck).narration !== "ja" && (
              <LevelPanel deck={deck} latest={latest} onChange={update} />
            )}
            <GammaPanel
              // A new language setting clears a prompt made for the old one.
              key={`${langOf(deck).slide}-${langOf(deck).narration}-${langOf(deck).jaLevel}-${langOf(deck).furigana}`}
              deck={deck}
            />
          </section>
        </div>
      </div>
      {presenting && (
        <PresentMode
          deck={deck}
          start={i}
          showNarration={showNarration}
          onToggleNarration={() => setShowNarration((v) => !v)}
          onClose={(at) => {
            setPresenting(false);
            setIndex(at);
          }}
        />
      )}
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center">
      <p className="text-gray-600 text-sm px-4 text-center">{children}</p>
    </main>
  );
}

function Header() {
  return (
    <header>
      <Link href="/coach" className="text-xs text-blue-600 hover:underline">
        ← AI Presentation Advice
      </Link>
      <h1 className="text-2xl font-bold text-gray-900">Presentation Studio</h1>
      <p className="text-sm text-gray-500">
        Edit your slides and narration, then present them here. Save your
        project to keep them.
      </p>
    </header>
  );
}

// ── Editing one slide ────────────────────────────────────────────────────────

function graphKey(g: GraphRef | null): string {
  if (!g) return "";
  return g.kind === "comparison"
    ? `c\u0000${pairKey(g)}`
    : `q\u0000${g.header}`;
}

function SlideEditor({
  deck,
  index,
  onChange,
}: {
  deck: Deck;
  index: number;
  onChange: (d: Deck) => void;
}) {
  const {
    dataset,
    advice,
    savedComparisons,
    chosenComparisons,
    comparisonDisplays,
    setComparisonDisplay,
  } = useSession();
  const slide = deck.slides[index];
  // Graphs the student can put on a slide: every question, and every comparison they saved, chose or got from the advice.
  const options = useMemo(() => {
    if (!dataset) return [];
    const out: { key: string; label: string; graph: GraphRef }[] = [];
    const seen = new Set<string>();
    const push = (g: GraphRef, label: string) => {
      const k = graphKey(g);
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ key: k, label, graph: g });
      }
    };
    if (slide.graph)
      push(
        slide.graph,
        `Current: ${slide.graph.kind === "comparison" ? `${slide.graph.targetHeader} — by ${slide.graph.groupHeader}` : slide.graph.header}`,
      );
    for (const c of [...chosenComparisons, ...savedComparisons]) {
      const groups = answerGroups(dataset, c.groupHeader);
      if (groups)
        push(
          { kind: "comparison", ...c, groups },
          `Comparison: ${c.targetHeader} — by ${c.groupHeader}`,
        );
    }
    for (const c of advice?.comparisons ?? [])
      push(
        {
          kind: "comparison",
          groupHeader: c.groupHeader,
          targetHeader: c.targetHeader,
          groups: c.groups,
        },
        `Comparison: ${c.targetHeader} — by ${c.groupHeader}`,
      );
    for (const q of dataset.questions)
      if (q.type !== "open_ended" && q.type !== "metadata")
        push({ kind: "question", header: q.header }, `Question: ${q.header}`);
    return out;
  }, [dataset, advice, savedComparisons, chosenComparisons, slide.graph]);

  const edit = (patch: Parameters<typeof editSlide>[2]) =>
    onChange(editSlide(deck, index, patch));
  const lang = langOf(deck);
  const ja = jaNarration(lang, slide);
  const g = slide.graph;
  const cmp =
    dataset && g?.kind === "comparison" ? computeComparison(dataset, g) : null;
  const choosable =
    !!cmp &&
    (cmp.target.type === "single_choice" || cmp.target.type === "ordinal");
  const dKey = g?.kind === "comparison" ? pairKey(g) : "";

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <p className="text-sm font-semibold text-gray-800">
        Edit slide {index + 1}
      </p>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-gray-600">Title</span>
        <input
          className={inputClass}
          value={slide.title}
          maxLength={LIMITS.title}
          onChange={(e) => edit({ title: e.target.value })}
        />
      </label>
      {slide.layout === "title" ? (
        <>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-gray-600">
              Subtitle (optional)
            </span>
            <input
              className={inputClass}
              value={slide.subtitle ?? ""}
              maxLength={LIMITS.subtitle}
              onChange={(e) => edit({ subtitle: e.target.value })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-gray-600">
                Presenter name(s) (optional)
              </span>
              <input
                className={inputClass}
                value={slide.presenter ?? ""}
                maxLength={LIMITS.presenter}
                placeholder="e.g. Group 3: Aiko Sato, Ken Tanaka"
                onChange={(e) => edit({ presenter: e.target.value })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-gray-600">
                Date (optional)
              </span>
              <input
                className={inputClass}
                value={slide.date ?? ""}
                maxLength={LIMITS.date}
                placeholder="e.g. 9 December 2026"
                onChange={(e) => edit({ date: e.target.value })}
              />
            </label>
          </div>
        </>
      ) : (
        <>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-gray-600">
              Bullet points (one per line)
            </span>
            <textarea
              className={inputClass}
              rows={4}
              value={bulletsToText(slide.bullets)}
              onChange={(e) => edit({ bullets: textToBullets(e.target.value) })}
            />
          </label>
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-gray-600">Graph</span>
              <select
                className={inputClass}
                value={graphKey(g)}
                onChange={(e) =>
                  edit({
                    graph:
                      options.find((o) => o.key === e.target.value)?.graph ??
                      null,
                  })
                }
              >
                <option value="">No graph</option>
                {options.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            {choosable && cmp && (
              <DisplayControls
                value={comparisonDisplays[dKey] ?? DEFAULT_DISPLAY}
                combinable={canCombine(cmp)}
                onChange={(d) => setComparisonDisplay(dKey, d)}
              />
            )}
          </div>
        </>
      )}
      {lang.slide !== "en" && slideStrings(slide).length > 0 && (
        <fieldset className="space-y-2 border-t border-gray-100 pt-3">
          <legend className="text-xs font-semibold text-gray-600">
            Japanese on this slide
          </legend>
          {slideStrings(slide).map((en, n) => (
            <label key={n} className="block space-y-1">
              <span className="text-xs text-gray-500">{en}</span>
              <input
                lang="ja"
                className={inputClass}
                value={jaText(lang, en) ?? ""}
                placeholder="(not prepared yet)"
                onChange={(e) => onChange(editJaText(deck, en, e.target.value))}
              />
            </label>
          ))}
        </fieldset>
      )}
      <label className="block space-y-1">
        <span className="text-xs font-medium text-gray-600">
          {lang.narration === "en"
            ? "Narration (what you will say)"
            : lang.narration === "ja"
              ? "English narration (the source for the Japanese)"
              : "English narration"}
          {deck.plan && (
            <span className="ml-2 font-normal text-gray-400" data-testid="slide-words">
              {wordCount(slide.narration)} words · about{" "}
              {slideTargets(deck.slides, deck.plan.duration)[index]} for{" "}
              {deck.plan.duration} minutes
            </span>
          )}
        </span>
        <textarea
          className={inputClass}
          rows={5}
          value={slide.narration}
          maxLength={LIMITS.narration}
          onChange={(e) => edit({ narration: e.target.value })}
        />
      </label>
      {lang.narration !== "en" && (
        <label className="block space-y-1">
          <span className="text-xs font-medium text-gray-600">
            Japanese narration ({lang.jaLevel})
          </span>
          <textarea
            lang="ja"
            className={inputClass}
            rows={5}
            value={ja.entry?.text ?? ""}
            maxLength={LIMITS.narration * 2}
            onChange={(e) =>
              onChange(editJaNarration(deck, slide, e.target.value))
            }
          />
          {ja.state === "outdated" && (
            <span className="block text-xs text-amber-700">
              The English has changed since this Japanese was made. Press
              “Prepare Japanese” to make it again, or edit it here.
            </span>
          )}
        </label>
      )}
    </div>
  );
}

// ── Narration level (one optional AI request for the whole deck) ─────────────

function LevelPanel({
  deck,
  latest,
  onChange,
}: {
  deck: Deck;
  latest: { current: Deck | null };
  onChange: (d: Deck) => void;
}) {
  const { dataset } = useSession();
  const running = useRef(false);
  const [level, setLevel] = useState<Level>(validLevel(deck.level));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);
  const [result, setResult] = useState<LevelResult | null>(null);
  const [undo, setUndo] = useState<Deck | null>(null);
  const withNarration = deck.slides.filter((s) => s.narration.trim()).length;

  const cached = cachedEnglish(deck, level);

  function reuse() {
    if (!cached) return;
    setUndo(deck);
    setResult(null);
    setError(null);
    onChange(cached);
  }

  async function adjust() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    setConfirm(false);
    try {
      const body = {
        level,
        slides: deck.slides.map((s) => ({
          title: s.title,
          bullets: s.bullets,
          narration: s.narration,
          groups:
            dataset && s.graph ? graphLabels(dataset, s.graph).groups : [],
        })),
      };
      const res = await fetch("/api/narration-level", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required")
        return setNeedAccess(true);
      if (!res.ok)
        throw new Error(
          data.error ?? "The AI could not answer. Please try again.",
        );
      setNeedAccess(false);
      const r = data as LevelResult;
      if (r.narrations.length !== deck.slides.length)
        throw new Error(
          "The answer did not match your slides. Nothing was changed.",
        );
      const now = latest.current ?? deck;
      setUndo(now);
      onChange(
        applyEnglishLevel(
          now,
          deck.slides,
          r.narrations,
          r.level,
          r.kept.map((k) => k.index),
        ),
      );
      setResult(r);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The AI could not answer. Please try again.",
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-gray-800">
          English narration level (optional)
        </p>
        <p className="text-xs text-gray-500">
          Rewrites the narration of all slides at one English level. Numbers and
          ideas stay the same; a slide whose new narration changes a number or
          adds a cause is kept as it is. A new level uses one AI request; a level
          you already made is reused.
          {deck.level && <> Current level: {LEVELS[deck.level]}.</>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={`${inputClass} w-auto`}
          value={level}
          onChange={(e) => setLevel(validLevel(e.target.value))}
          aria-label="English narration level"
        >
          {(Object.keys(LEVELS) as Level[]).map((l) => (
            <option key={l} value={l}>
              {LEVELS[l]}
            </option>
          ))}
        </select>
        {cached && deck.level !== level ? (
          <button type="button" onClick={reuse} className={smallBtn}>
            Use the {level} version already made
          </button>
        ) : confirm ? (
          <>
            <span className="text-xs text-gray-600">
              Rewrite {withNarration} narrations at {level}?
            </span>
            <button
              type="button"
              onClick={adjust}
              className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Yes, adjust
            </button>
            <button
              type="button"
              onClick={() => setConfirm(false)}
              className={smallBtn}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy || withNarration === 0}
            onClick={() => setConfirm(true)}
            className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-emerald-300 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
          >
            {busy ? "Adjusting… (up to a minute)" : "Adjust narration level"}
          </button>
        )}
        {undo && !busy && (
          <button
            type="button"
            className={smallBtn}
            onClick={() => {
              // Keep translations and versions made since; only the English goes back.
              onChange({ ...undo, lang: latest.current?.lang });
              setUndo(null);
              setResult(null);
            }}
          >
            Undo
          </button>
        )}
      </div>
      {needAccess && <AccessCodeForm compact onSuccess={adjust} />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <div className="text-xs text-gray-600 space-y-1">
          {result.source === "mock" ? (
            <p className="text-amber-800">
              Practice mode — no AI was used, so the narration did not change.
            </p>
          ) : (
            <p className="text-emerald-700">
              Narration adjusted to {LEVELS[result.level]}.
            </p>
          )}
          {result.kept.map((k) => (
            <p key={k.index}>
              Slide {k.index + 1} kept as it was: {k.reason}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Presentation mode ────────────────────────────────────────────────────────

function PresentMode({
  deck,
  start,
  showNarration,
  onToggleNarration,
  onClose,
}: {
  deck: Deck;
  start: number;
  showNarration: boolean;
  onToggleNarration: () => void;
  onClose: (index: number) => void;
}) {
  const { dataset } = useSession();
  const [index, setIndex] = useState(start);
  const ref = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const indexRef = useRef(start);
  indexRef.current = index;
  const count = deck.slides.length;

  // Callbacks in refs, so the effect below runs once (one full-screen request).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const toggleRef = useRef(onToggleNarration);
  toggleRef.current = onToggleNarration;

  const close = useCallback(() => {
    if (document.fullscreenElement && document.exitFullscreen)
      document.exitFullscreen().catch(() => {});
    onCloseRef.current(indexRef.current);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el?.requestFullscreen) {
      el.requestFullscreen()
        .then(() => (entered.current = true))
        .catch(() => (entered.current = false)); // the overlay still fills the window
    }
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) {
        e.preventDefault();
        setIndex((n) => stepSlide(n, 1, count));
      } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) {
        e.preventDefault();
        setIndex((n) => stepSlide(n, -1, count));
      } else if (k === "Home") setIndex(0);
      else if (k === "End") setIndex(count - 1);
      else if (k === "n" || k === "N") toggleRef.current();
      else if (k === "Escape") close();
    };
    // Leaving full screen with the browser's own Esc also ends the presentation.
    const onFs = () => {
      if (entered.current && !document.fullscreenElement)
        onCloseRef.current(indexRef.current);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [count, close]);

  if (!dataset) return null;
  const slide = deck.slides[index];
  return (
    <div
      ref={ref}
      className="fixed inset-0 z-50 bg-gray-900 flex flex-col"
      data-testid="present-mode"
    >
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        <div className="w-full max-w-[min(100%,calc((100vh-12rem)*16/9))] aspect-video rounded-lg overflow-hidden bg-white">
          <SlideView
            slide={slide}
            index={index}
            count={count}
            dataset={dataset}
            large
            lang={langOf(deck)}
          />
        </div>
      </div>
      {showNarration && (
        <div className="max-h-40 overflow-auto bg-gray-800 text-gray-100 px-6 py-3 text-lg leading-relaxed">
          <NarrationText slide={slide} lang={langOf(deck)} dark />
        </div>
      )}
      <div className="flex items-center justify-between gap-3 px-4 py-2 bg-gray-900 text-gray-300 text-sm">
        <div className="flex gap-2">
          <button
            type="button"
            className="px-3 py-1 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-30"
            disabled={index === 0}
            onClick={() => setIndex(stepSlide(index, -1, count))}
          >
            ← Previous
          </button>
          <button
            type="button"
            className="px-3 py-1 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-30"
            disabled={index === count - 1}
            onClick={() => setIndex(stepSlide(index, 1, count))}
          >
            Next →
          </button>
        </div>
        <span className="tabular-nums">
          {index + 1} / {count} · ← → to move · N narration · Esc to exit
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            className="px-3 py-1 rounded bg-gray-700 hover:bg-gray-600"
            onClick={onToggleNarration}
          >
            {showNarration ? "Hide narration" : "Show narration"}
          </button>
          <button
            type="button"
            className="px-3 py-1 rounded bg-gray-700 hover:bg-gray-600"
            onClick={close}
          >
            Exit
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Gamma / Felo prompt from these slides (no AI request) ───────────────────

function GammaPanel({ deck }: { deck: Deck }) {
  const { dataset, comparisonDisplays } = useSession();
  const [result, setResult] = useState<DeckPrompt | null>(null);
  // Made only when the button is pressed, from the slides as they are now.
  const [missing, setMissing] = useState<string[]>([]);
  const generate = () => {
    if (!dataset) return;
    const gaps = missingJapanese(dataset, deck);
    setMissing(gaps);
    setResult(
      gaps.length ? null : deckGammaPrompt(dataset, deck, comparisonDisplays),
    );
  };
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-gray-800">
          Make the slides in Gamma or Felo (optional)
        </p>
        <p className="text-xs text-gray-500">
          A prompt with your slides exactly as they are here: titles, bullet
          points, your graphs with the real numbers, in your order. Your
          narration goes into the speaker notes of each slide, not on the
          slides. It follows your slide and narration languages. This does not
          use the AI.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={generate}
          className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50"
        >
          {result
            ? "Update Gamma / Felo Prompt"
            : "Generate Gamma / Felo Prompt"}
        </button>
        {result && (
          <CopyButton
            text={result.prompt}
            label="Copy prompt"
            className="text-sm text-blue-600"
          />
        )}
      </div>
      {missing.length > 0 && (
        <p className="text-xs text-amber-800" role="alert">
          The prompt was not made because Japanese is still missing:{" "}
          {missing.join(", ")}. Press “Prepare Japanese” above, or choose English.
        </p>
      )}
      {result && usesPlaceholders(deck) && (
        <p className="text-xs text-amber-800">
          This prompt contains 【練習】 placeholders from practice mode.
        </p>
      )}
      {result && (
        <>
          {result.missingNarration.length > 0 && (
            <p className="text-xs text-amber-800">
              No narration yet for slide
              {result.missingNarration.length > 1 ? "s" : ""}{" "}
              {result.missingNarration.join(", ")} (their speaker notes will be
              empty).
            </p>
          )}
          <textarea
            readOnly
            value={result.prompt}
            className="w-full h-72 text-xs font-mono border border-gray-200 rounded-lg p-3 bg-gray-50"
            aria-label="Gamma / Felo prompt"
          />
          <p className="text-xs text-gray-500">
            After changing your slides, press the button again so the prompt
            matches them. In Gamma, paste it as your prompt, then export to
            PowerPoint: the narration should appear in each slide&apos;s speaker
            notes.
          </p>
        </>
      )}
    </div>
  );
}
