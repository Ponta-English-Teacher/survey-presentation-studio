"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/SessionProvider";
import { exportProject, importProject, projectFileName } from "@/lib/project";

/** Save the whole project as a JSON file, or open a saved one (no AI request). */
export default function ProjectButtons({ openOnly = false }: { openOnly?: boolean }) {
  const { base, fileName, overrides, researchContext, advice, narrations, chosenComparisons, savedComparisons, comparisonDisplays, presentation, loadProject } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);

  function save() {
    if (!base) return;
    const state = { base, fileName, overrides, researchContext, advice, narrations, chosenComparisons, savedComparisons, comparisonDisplays, presentation };
    const blob = new Blob([exportProject(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = projectFileName(state);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function open(file: File) {
    try {
      const p = importProject(await file.text());
      loadProject(p);
      setMessage(null);
      router.push(p.presentation ? "/studio" : p.advice ? "/coach" : "/findings");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not open this file.");
    }
  }

  const btn = "text-[13px] font-medium px-2.5 py-1 rounded-md border border-gray-200 text-gray-700 hover:border-blue-300 hover:text-blue-700 whitespace-nowrap";
  return (
    <div className="flex items-center gap-2">
      {!openOnly && base && (
        <button type="button" onClick={save} className={btn} title="Save your data, AI advice and narrations as a file">
          Save project
        </button>
      )}
      <button type="button" onClick={() => input.current?.click()} className={btn} title="Open a project you saved before">
        Open project
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        data-testid="project-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) open(f);
          e.target.value = "";
        }}
      />
      {message && <span className="text-xs text-red-600">{message}</span>}
    </div>
  );
}
