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

/** A real graph drawn from the survey data, with the student's graph settings. */
export function SlideGraph({
  dataset,
  graph,
}: {
  dataset: SurveyDataset;
  graph: GraphRef;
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
    return (
      <ComparisonView
        comparison={content.c}
        smallGroups={content.small}
        display={display}
        chartOnly
      />
    );
  }
  return <QuestionResult analysis={content.a} />;
}

export function graphTitle(graph: GraphRef): string {
  return graph.kind === "comparison"
    ? `${graph.targetHeader} — by ${graph.groupHeader}`
    : graph.header;
}

/** One slide: title, bullet points and the graph (narration is shown separately). */
export function SlideView({
  slide,
  index,
  count,
  dataset,
  large = false,
}: {
  slide: Slide;
  index: number;
  count: number;
  dataset: SurveyDataset;
  large?: boolean;
}) {
  const bullets = visibleBullets(slide);
  const title = slide.title.trim();
  return (
    <div
      className={`relative bg-white flex flex-col ${large ? "p-10 gap-6" : "p-6 gap-4"} h-full`}
      aria-label={`Slide ${index + 1}`}
    >
      <h2
        className={`font-bold text-gray-900 leading-tight ${large ? "text-4xl" : "text-2xl"} ${title ? "" : "text-gray-300"}`}
      >
        {title || "(No title yet)"}
      </h2>
      <div
        className={`flex-1 min-h-0 grid gap-6 ${slide.graph && bullets.length ? "md:grid-cols-[2fr_3fr]" : ""}`}
      >
        {bullets.length > 0 && (
          <ul
            className={`space-y-2 list-disc pl-6 text-gray-800 ${large ? "text-2xl leading-snug" : "text-base"}`}
          >
            {bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        )}
        {slide.graph && (
          <div className="min-w-0 overflow-auto">
            <p
              className={`font-semibold text-gray-600 mb-2 ${large ? "text-base" : "text-xs"}`}
            >
              {graphTitle(slide.graph)}
            </p>
            {/* Larger chart text on the big screen. */}
            <div style={large ? { zoom: 1.5 } : undefined}>
              <SlideGraph dataset={dataset} graph={slide.graph} />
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
