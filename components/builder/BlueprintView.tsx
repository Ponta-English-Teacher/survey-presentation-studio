"use client";

import type { PresentationBlueprint } from "@/lib/blueprint";
import SlideCard from "./SlideCard";
import GammaFeloPanel from "./GammaFeloPanel";

interface Props {
  blueprint: PresentationBlueprint;
  onRegenerate: () => void;
  generating: boolean;
}

export default function BlueprintView({
  blueprint,
  onRegenerate,
  generating,
}: Props) {
  return (
    <div className="space-y-6">
      {/* Story section */}
      <div className="bg-white border border-gray-200 rounded-xl px-5 py-5 space-y-2">
        <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
          Presentation story
        </p>
        <h2 className="text-lg font-bold text-gray-900">
          {blueprint.presentationTitle}
        </h2>
        <p className="text-sm text-gray-700 leading-relaxed">
          {blueprint.overallStory}
        </p>
        <p className="text-xs text-gray-400">
          {blueprint.slides.length} slides
        </p>
      </div>

      {/* Slide cards */}
      <div className="space-y-3">
        {blueprint.slides.map((slide) => (
          <SlideCard key={slide.slideNumber} slide={slide} />
        ))}
      </div>

      {/* Gamma / Felo prompt panel */}
      <GammaFeloPanel blueprint={blueprint} />

      {/* Regenerate */}
      <div className="flex justify-end">
        <button
          onClick={onRegenerate}
          disabled={generating}
          className="text-sm font-medium text-gray-500 hover:text-gray-700 transition-colors disabled:opacity-40"
        >
          Regenerate blueprint →
        </button>
      </div>
    </div>
  );
}
