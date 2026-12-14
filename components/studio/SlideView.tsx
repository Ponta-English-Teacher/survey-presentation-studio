"use client";

import { useMemo } from "react";
import type { SurveyDataset } from "@/lib/engine";
import { describeQuestion } from "@/lib/engine";
import { computeComparison, pairKey } from "@/lib/advice/comparisons";
import { visibleBullets, type GraphRef, type Slide } from "@/lib/studio/deck";
import ComparisonView, {
  DEFAULT_DISPLAY,
} from "@/components/explorer/ComparisonView";
import QuestionResult from "@/components/explorer/QuestionResult";
import { useSession } from "@/components/shell/SessionProvider";
import { StudioChart } from "./StudioChart";
import { graphTitles } from "@/lib/studio/graphLabels";
import {
  defaultLang,
  jaDate,
  slideText,
  type LangData,
} from "@/lib/studio/language";

/** One piece of slide text: English, Japanese, or English with Japanese under it. */
function Text({ lang, en }: { lang: LangData; en: string }) {
  const t = slideText(lang, en);
  if (!t.ja) return <>{t.en}</>;
  if (!t.en) return <span lang="ja">{t.ja}</span>;
  return (
    <>
      <span className="block">{t.en}</span>
      <span className="block text-[0.8em] font-normal opacity-80" lang="ja">
        {t.ja}
      </span>
    </>
  );
}

/** A real graph drawn from the survey data, with the student's graph settings. */
export function SlideGraph({
  dataset,
  graph,
  lang = defaultLang(),
}: {
  dataset: SurveyDataset;
  graph: GraphRef;
  lang?: LangData;
}) {
  const { comparisonDisplays } = useSession();
  const content = useMemo(() => {
    if (graph.kind === "comparison") {
      const c = computeComparison(dataset, graph);
      return c
        ? {
            kind: "cmp" as const,
            c,
            small: c.groups.filter((g) => g.size < 5).map((g) => g.label),
          }
        : null;
    }
    const q = dataset.questions.find((x) => x.header === graph.header);
    return q ? { kind: "q" as const, a: describeQuestion(dataset, q) } : null;
  }, [dataset, graph]);
  if (!content)
    return (
      <p className="text-sm text-gray-400">
        This graph is not in the current survey data.
      </p>
    );
  if (content.kind === "cmp") {
    const display =
      comparisonDisplays[
        pairKey({
          groupHeader: content.c.group.header,
          targetHeader: content.c.target.header,
        })
      ] ?? DEFAULT_DISPLAY;
    if (lang.slide !== "en")
      return <StudioChart lang={lang} comparison={content.c} display={display} />;
    return (
      <ComparisonView
        comparison={content.c}
        smallGroups={content.small}
        display={display}
        chartOnly
      />
    );
  }
  if (lang.slide !== "en")
    return <StudioChart lang={lang} analysis={content.a} />;
  return <QuestionResult analysis={content.a} />;
}

/** One slide: title, bullet points and the graph (narration is shown separately). */
export function SlideView({
  slide,
  index,
  count,
  dataset,
  large = false,
  lang = defaultLang(),
}: {
  slide: Slide;
  index: number;
  count: number;
  dataset: SurveyDataset;
  large?: boolean;
  lang?: LangData;
}) {
  const bullets = visibleBullets(slide);
  const title = slide.title.trim();
  if (slide.layout === "title")
    return <TitleSlide slide={slide} large={large} lang={lang} />;
  const bilingual = lang.slide === "both";
  const heading = slide.graph ? graphTitles(lang, slide.graph) : null;
  return (
    <div
      className={`relative bg-white flex flex-col ${large ? "p-10 gap-6" : "p-6 gap-4"} h-full`}
      aria-label={`Slide ${index + 1}`}
    >
      <h2
        className={`font-bold text-gray-900 leading-tight ${large ? (bilingual ? "text-3xl" : "text-4xl") : bilingual ? "text-xl" : "text-2xl"} ${title ? "" : "text-gray-300"}`}
      >
        {title ? <Text lang={lang} en={title} /> : "(No title yet)"}
      </h2>
      <div
        className={`flex-1 min-h-0 grid gap-6 ${slide.graph && bullets.length ? "md:grid-cols-[2fr_3fr]" : ""}`}
      >
        {bullets.length > 0 && (
          <ul
            className={`space-y-2 list-disc pl-6 text-gray-800 ${large ? (bilingual ? "text-xl leading-snug overflow-auto" : "text-2xl leading-snug") : bilingual ? "text-sm overflow-auto" : "text-base"}`}
          >
            {bullets.map((b, i) => (
              <li key={i}>
                <Text lang={lang} en={b} />
              </li>
            ))}
          </ul>
        )}
        {slide.graph && (
          <div className="min-w-0 overflow-auto">
            <p
              className={`font-semibold text-gray-600 mb-2 ${large ? "text-base" : "text-xs"}`}
            >
              {heading!.en && <span className="block">{heading!.en}</span>}
              {heading!.ja && (
                <span className="block" lang="ja">
                  {heading!.ja}
                </span>
              )}
            </p>
            {/* Larger chart text on the big screen. */}
            <div style={large ? { zoom: 1.5 } : undefined}>
              <SlideGraph dataset={dataset} graph={slide.graph} lang={lang} />
            </div>
          </div>
        )}
      </div>
      <span
        className={`absolute bottom-3 right-4 text-gray-400 tabular-nums ${large ? "text-base" : "text-xs"}`}
      >
        {index + 1} / {count}
      </span>
    </div>
  );
}

/** The opening slide: a large centred title, subtitle, presenters and date. */
function TitleSlide({
  slide,
  large,
  lang,
}: {
  slide: Slide;
  large: boolean;
  lang: LangData;
}) {
  const title = slide.title.trim();
  const subtitle = slide.subtitle?.trim();
  const who = slide.presenter?.trim();
  const raw = slide.date?.trim();
  const date =
    !raw || lang.slide === "en"
      ? raw
      : lang.slide === "ja" || jaDate(raw) === raw
        ? jaDate(raw)
        : `${raw} / ${jaDate(raw)}`;
  return (
    <div
      className={`relative h-full bg-white flex flex-col justify-center ${large ? "px-24" : "px-12"}`}
      aria-label="Title slide"
    >
      <div
        className={`absolute left-0 top-0 bottom-0 bg-blue-700 ${large ? "w-4" : "w-2"}`}
      />
      <h1
        className={`font-bold text-gray-900 leading-tight ${large ? "text-6xl" : "text-3xl"} ${title ? "" : "text-gray-300"}`}
      >
        {title ? <Text lang={lang} en={title} /> : "(No title yet)"}
      </h1>
      {subtitle && (
        <p
          className={`mt-4 text-gray-600 leading-snug ${large ? "text-3xl" : "text-lg"}`}
        >
          <Text lang={lang} en={subtitle} />
        </p>
      )}
      {(who || date) && (
        <div
          className={`border-t border-gray-200 text-gray-700 ${large ? "mt-12 pt-6 text-2xl" : "mt-6 pt-3 text-sm"}`}
        >
          {who && <p className="font-medium">{who}</p>}
          {date && <p className="text-gray-500">{date}</p>}
        </div>
      )}
    </div>
  );
}
