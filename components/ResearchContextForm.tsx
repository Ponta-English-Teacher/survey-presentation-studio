"use client";

import { useState } from "react";
import type {
  ResearchContext,
  ResearchSetting,
  AITask,
  AIEmphasis,
  Audience,
  StudentLevel,
} from "@/lib/research-context";

interface Props {
  context: ResearchContext;
  onChange: (ctx: ResearchContext) => void;
}

// ── Option definitions ────────────────────────────────────────────────────────

const SETTING_OPTIONS: { value: ResearchSetting; label: string }[] = [
  { value: "classroom_survey_practice", label: "Classroom survey" },
  { value: "classroom_survey_outside", label: "With outside participants" },
  { value: "graduation_thesis", label: "Graduation thesis" },
  { value: "independent_research", label: "Independent research" },
  { value: "other", label: "Other" },
];

const TASK_OPTIONS: { value: AITask; label: string }[] = [
  { value: "discover_findings", label: "Discover interesting findings" },
  { value: "explain_relationships", label: "Explain relationships between variables" },
  { value: "build_presentation", label: "Build a presentation" },
  { value: "rigorous_analysis", label: "Perform more rigorous statistical analysis" },
  { value: "graduation_thesis_support", label: "Support a graduation thesis" },
];

const EMPHASIS_OPTIONS: { value: AIEmphasis; label: string }[] = [
  { value: "interesting_stories", label: "Interesting stories" },
  { value: "relationships", label: "Relationships" },
  { value: "statistical_analysis", label: "Statistics" },
  { value: "balanced", label: "Balanced ✦" },
];

const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [
  { value: "classmates", label: "Classmates" },
  { value: "teacher", label: "Teacher" },
  { value: "academic", label: "Academic audience" },
  { value: "general", label: "General public" },
];

const LEVEL_OPTIONS: { value: StudentLevel; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "graduation_thesis", label: "Thesis level" },
];

// ── Pill button ───────────────────────────────────────────────────────────────

function PillButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg border text-sm transition-colors ${
        selected
          ? "bg-blue-600 text-white border-blue-600 font-medium"
          : "bg-white text-gray-700 border-gray-200 hover:border-blue-300 hover:text-blue-700"
      }`}
    >
      {children}
    </button>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ResearchContextForm({ context, onChange }: Props) {
  const [open, setOpen] = useState(false);

  // Multi-select toggles — keep at least one item selected in each group
  function toggleSetting(value: ResearchSetting) {
    const already = context.researchSetting.includes(value);
    if (already && context.researchSetting.length === 1) return;
    const next = already
      ? context.researchSetting.filter((s) => s !== value)
      : [...context.researchSetting, value];
    onChange({ ...context, researchSetting: next });
  }

  function toggleTask(value: AITask) {
    const already = context.aiTasks.includes(value);
    if (already && context.aiTasks.length === 1) return;
    const next = already
      ? context.aiTasks.filter((t) => t !== value)
      : [...context.aiTasks, value];
    onChange({ ...context, aiTasks: next });
  }

  function set<K extends keyof ResearchContext>(field: K, value: ResearchContext[K]) {
    onChange({ ...context, [field]: value });
  }

  // Collapsed summary
  const settingLabel =
    context.researchSetting.length === 1
      ? (SETTING_OPTIONS.find((o) => o.value === context.researchSetting[0])?.label ?? "")
      : `${context.researchSetting.length} settings`;
  const taskLabel =
    context.aiTasks.length === 1
      ? (TASK_OPTIONS.find((o) => o.value === context.aiTasks[0])?.label ?? "")
      : `${context.aiTasks.length} AI tasks`;
  const levelLabel =
    LEVEL_OPTIONS.find((o) => o.value === context.studentLevel)?.label ?? "";
  const hypothesisSuffix = context.hypothesis.trim() ? " · Has hypothesis" : "";
  const summary = `${settingLabel} · ${taskLabel} · ${levelLabel}${hypothesisSuffix}`;

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      {/* Header / collapsed view */}
      <button
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-gray-50 transition-colors"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800">AI Configuration</p>
          {!open && (
            <p className="text-xs text-gray-400 mt-0.5 truncate">{summary}</p>
          )}
        </div>
        <span className="text-gray-400 text-xs flex-shrink-0 ml-3">
          {open ? "▲ Done" : "▼ Customize"}
        </span>
      </button>

      {/* Expanded form */}
      {open && (
        <div className="border-t border-gray-100 px-5 py-5 space-y-5">
          <p className="text-xs text-gray-500 leading-relaxed">
            These settings tell the AI <em>how to think</em> — not just who you are.
            Every choice changes how the AI interprets your data, what it prioritizes,
            and how it communicates results.
          </p>

          {/* 1. Research Setting */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              1. Research Setting{" "}
              <span className="font-normal normal-case tracking-normal text-gray-300">
                — select all that apply
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {SETTING_OPTIONS.map((opt) => (
                <PillButton
                  key={opt.value}
                  selected={context.researchSetting.includes(opt.value)}
                  onClick={() => toggleSetting(opt.value)}
                >
                  {opt.label}
                </PillButton>
              ))}
            </div>
          </section>

          {/* 2. AI Tasks */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              2. AI Tasks{" "}
              <span className="font-normal normal-case tracking-normal text-gray-300">
                — select all that apply
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {TASK_OPTIONS.map((opt) => (
                <PillButton
                  key={opt.value}
                  selected={context.aiTasks.includes(opt.value)}
                  onClick={() => toggleTask(opt.value)}
                >
                  {opt.label}
                </PillButton>
              ))}
            </div>
            <p className="text-xs text-gray-400 leading-relaxed">
              The AI combines all selected tasks. For example: Discover findings +
              Build a presentation → the AI identifies the strongest findings and
              organizes them into a presentation narrative.
            </p>
          </section>

          {/* 3. AI Emphasis */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              3. AI Emphasis{" "}
              <span className="font-normal normal-case tracking-normal text-gray-300">
                — ✦ recommended for most surveys
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {EMPHASIS_OPTIONS.map((opt) => (
                <PillButton
                  key={opt.value}
                  selected={context.aiEmphasis === opt.value}
                  onClick={() => set("aiEmphasis", opt.value)}
                >
                  {opt.label}
                </PillButton>
              ))}
            </div>
          </section>

          {/* 4. Audience */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              4. Audience
            </p>
            <div className="flex flex-wrap gap-2">
              {AUDIENCE_OPTIONS.map((opt) => (
                <PillButton
                  key={opt.value}
                  selected={context.audience === opt.value}
                  onClick={() => set("audience", opt.value)}
                >
                  {opt.label}
                </PillButton>
              ))}
            </div>
          </section>

          {/* 5. Student Level */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              5. Student Level
            </p>
            <div className="flex flex-wrap gap-2">
              {LEVEL_OPTIONS.map((opt) => (
                <PillButton
                  key={opt.value}
                  selected={context.studentLevel === opt.value}
                  onClick={() => set("studentLevel", opt.value)}
                >
                  {opt.label}
                </PillButton>
              ))}
            </div>
          </section>

          {/* 6. Research Question / Hypothesis */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
              6. Research Question / Hypothesis{" "}
              <span className="font-normal normal-case tracking-normal text-gray-300">
                — optional
              </span>
            </p>
            <textarea
              rows={3}
              value={context.hypothesis}
              onChange={(e) => set("hypothesis", e.target.value)}
              placeholder="e.g. Students who have a part-time job spend more money per month than those who do not."
              className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 text-gray-800 placeholder:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none leading-relaxed"
            />
            <p className="text-xs text-gray-400 leading-relaxed">
              When provided, the AI will evaluate every finding against this question
              and explicitly say whether the data appears to support it.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
