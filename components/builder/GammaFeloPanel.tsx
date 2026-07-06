"use client";

import { useMemo, useState } from "react";
import type { PresentationBlueprint } from "@/lib/blueprint";
import { formatGammaPrompt } from "@/lib/gamma-prompt-formatter";

interface Props {
  blueprint: PresentationBlueprint;
}

export default function GammaFeloPanel({ blueprint }: Props) {
  const [copied, setCopied] = useState(false);

  const prompt = useMemo(() => formatGammaPrompt(blueprint), [blueprint]);

  function handleCopy() {
    navigator.clipboard.writeText(prompt).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 bg-gray-50 border-b border-gray-200">
        <div>
          <p className="text-sm font-semibold text-gray-800">
            Gamma / Felo Prompt
          </p>
          <p className="text-xs text-gray-500 mt-0.5">
            Copy this into Gamma or Felo to generate your presentation slides.
          </p>
        </div>
        <button
          onClick={handleCopy}
          className={`flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
            copied
              ? "bg-green-100 text-green-700"
              : "bg-blue-600 text-white hover:bg-blue-700"
          }`}
        >
          {copied ? "Copied!" : "Copy prompt"}
        </button>
      </div>

      {/* Prompt text */}
      <textarea
        readOnly
        value={prompt}
        className="w-full h-72 px-5 py-4 text-xs font-mono text-gray-700 bg-white resize-none focus:outline-none"
        spellCheck={false}
      />
    </div>
  );
}
