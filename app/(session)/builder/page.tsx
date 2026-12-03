"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import { buildFinding, findingId } from "@/lib/explorer/findings";
import { findingEvidence } from "@/lib/presentation-coach/advice";
import { buildCoachRequest } from "@/lib/presentation-coach/evidence";
import {
  buildPlan,
  commentProgress,
  conclusionSlide,
  findingSlide,
  findingsNotInPlan,
  insertSlide,
  mergePlan,
  moveSlide,
  participantsTextSlide,
  questionSlide,
  removeSlide,
  slideIdFor,
  talkingPointsFor,
  titleSlide,
  updateSlide,
} from "@/lib/presentation-builder/plan";
import { formatPresentationPrompt, formatSpeakingPoints, speakingPointsFileName } from "@/lib/presentation-builder/outputs";
import type { PlanSlide } from "@/lib/presentation-builder/types";
import SlideEditor from "@/components/presentation/SlideEditor";
import { CommentProgressBar, PlanPreview, SlideList, TextOutput, type AddOption } from "@/components/presentation/PlanViews";

type Tab = "edit" | "preview" | "speaking" | "gamma";
const TABS: { id: Tab; label: string }[] = [
  { id: "edit", label: "Edit slides" },
  { id: "preview", label: "Preview" },
  { id: "speaking", label: "My speaking points" },
  { id: "gamma", label: "Gamma / Felo prompt" },
];

export default function PresentationBuilderPage() {
  const { profile, dataset, researchContext, selectedFindings, coachAdvice, presentationPlan: plan, setPresentationPlan } = useSession();
  const [tab, setTab] = useState<Tab>("edit");
  const [chosenId, setActiveId] = useState<string | null>(null);
  const [confirmRebuild, setConfirmRebuild] = useState(false);

  // Charts and numbers are always recalculated from the data (never stored in the plan).
  const evidence = useMemo(() => {
    const map = new Map<string, SelectedFinding>();
    if (!dataset) return map;
    for (const s of plan?.slides ?? []) if (s.ref) map.set(findingId(s.ref), buildFinding(dataset, s.ref));
    return map;
  }, [dataset, plan]);
  const evidenceFor = useCallback(
    (ref: FindingRef) => evidence.get(findingId(ref)) ?? (dataset ? buildFinding(dataset, ref) : null),
    [evidence, dataset]
  );

  const activeId = plan?.slides.some((s) => s.id === chosenId) ? chosenId! : plan?.slides[0]?.id ?? "";
  const active = plan?.slides.find((s) => s.id === activeId) ?? null;
  const activeFinding = active?.ref ? evidenceFor(active.ref) : null;

  // Evidence for checking numbers the student types into talking points.
  const activeEvidence = useMemo(() => {
    if (!profile || !activeFinding?.evidence) return null;
    const req = buildCoachRequest(profile, [activeFinding], researchContext);
    return req.findings[0] ? findingEvidence(req.findings[0], req) : null;
  }, [profile, activeFinding, researchContext]);

  const speaking = useMemo(() => (plan ? formatSpeakingPoints(plan) : ""), [plan]);
  const gamma = useMemo(() => (plan ? formatPresentationPrompt(plan, evidenceFor) : ""), [plan, evidenceFor]);

  if (!profile || !dataset) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">No survey data found. Please upload a CSV first.</p>
          <Link href="/" className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800">
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  const pointsCtx = { profile, researchContext, advice: coachAdvice };
  const newPlan = () => buildPlan({ ...pointsCtx, findings: selectedFindings });
  const slideFor = (f: SelectedFinding): PlanSlide => findingSlide(f, talkingPointsFor([f], pointsCtx).get(f.id));

  const header = (
    <header className="space-y-1">
      <h1 className="text-2xl font-bold text-gray-900">Presentation Builder</h1>
      <p className="text-gray-500 text-sm">
        AI-supported presentation, <span className="font-semibold text-emerald-700">student-owned interpretation</span>. The coach gives you
        verified charts and ideas for what to say — the comments are yours.
      </p>
    </header>
  );

  // ── No plan yet ─────────────────────────────────────────────────────────────
  if (!plan) {
    const usable = selectedFindings.filter((f) => !f.error);
    return (
      <main className="min-h-screen bg-gray-50">
        <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
          {header}
          <section className="bg-white border border-gray-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-900">Create your presentation plan</h2>
            <p className="text-sm text-gray-600">
              We will turn your {usable.length} selected result{usable.length === 1 ? "" : "s"} into slides, in your current order
              {coachAdvice ? " (from the AI Coach story)" : ""}: a title, your research question, who answered, one slide per result,
              and a conclusion. You can add, remove and reorder slides afterwards.
            </p>
            {usable.length > 0 ? (
              <ol className="text-sm text-gray-700 list-decimal pl-5 space-y-0.5">
                {usable.map((f) => (
                  <li key={f.id}>{f.title}</li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                You have not selected any results yet. Choose some in the{" "}
                <Link className="underline" href="/findings">
                  Data Explorer
                </Link>{" "}
                or the{" "}
                <Link className="underline" href="/coach">
                  AI Presentation Coach
                </Link>
                .
              </p>
            )}
            {!coachAdvice && usable.length > 0 && (
              <p className="text-xs text-gray-500">Tip: ask the AI Presentation Coach first for a suggested order. Talking points are provided either way.</p>
            )}
            <button
              type="button"
              onClick={() => setPresentationPlan(newPlan())}
              className="text-sm font-semibold px-5 py-3 rounded-xl bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
            >
              Create my presentation plan
            </button>
            <p className="text-xs text-gray-400">This does not use AI and costs nothing — it uses your verified results.</p>
          </section>
        </div>
      </main>
    );
  }

  // ── With a plan ─────────────────────────────────────────────────────────────
  const progress = commentProgress(plan);
  const missing = findingsNotInPlan(plan, selectedFindings);
  const inPlan = new Set(plan.slides.map((s) => s.id));
  const addOptions: AddOption[] = [
    ...missing.map((f) => ({ key: `sel:${f.id}`, group: "Your selected results", label: f.title, add: () => addSlide(slideFor(f)) })),
    ...profile.questions
      .filter((a) => a.question.type !== "metadata")
      .map((a) => ({ kind: "individual" as const, question: a.question.header }))
      .filter((ref) => !inPlan.has(slideIdFor("finding", ref)) && !missing.some((f) => f.id === findingId(ref)))
      .map((ref) => ({
        key: `q:${ref.question}`,
        group: "Other survey questions",
        label: ref.question,
        add: () => addSlide(slideFor(buildFinding(dataset, ref))),
      })),
    ...([
      !inPlan.has("title") && { key: "title", group: "Other slides", label: "Title slide", add: () => addSlide(titleSlide(researchContext, profile.respondents)) },
      !inPlan.has("question") &&
        questionSlide(researchContext) && { key: "question", group: "Other slides", label: "Research question", add: () => addSlide(questionSlide(researchContext)!) },
      !plan.slides.some((s) => s.kind === "participants") && {
        key: "participants",
        group: "Other slides",
        label: "Participants",
        add: () => addSlide(participantsTextSlide(profile.respondents)),
      },
      !inPlan.has("conclusion") && { key: "conclusion", group: "Other slides", label: "Conclusion", add: () => addSlide(conclusionSlide(plan.slides, researchContext)) },
    ].filter(Boolean) as AddOption[]),
  ];

  function addSlide(slide: PlanSlide) {
    setPresentationPlan(insertSlide(plan!, slide));
    setActiveId(slide.id);
    setTab("edit");
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 py-10 space-y-5">
        {header}

        <CommentProgressBar
          plan={plan}
          progress={progress}
          onJump={(id) => {
            setActiveId(id);
            setTab("edit");
          }}
        />

        {missing.length > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-900 flex flex-wrap items-center gap-2">
            <span>
              {missing.length} selected result{missing.length === 1 ? " is" : "s are"} not in your plan yet:
            </span>
            {missing.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => addSlide(slideFor(f))}
                className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white border border-blue-200 hover:bg-blue-100"
              >
                + {f.title}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="flex gap-1 border-b border-gray-200 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${
                  tab === t.id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {confirmRebuild ? (
            <span className="flex items-center gap-2 text-xs text-gray-600">
              Rebuild from your current selections? Your comments and edits are kept.
              <button
                type="button"
                className="font-semibold text-blue-700"
                onClick={() => {
                  setPresentationPlan(mergePlan(plan, newPlan()));
                  setConfirmRebuild(false);
                }}
              >
                Rebuild
              </button>
              <button type="button" className="text-gray-500" onClick={() => setConfirmRebuild(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" className="text-xs text-gray-500 hover:text-gray-800" onClick={() => setConfirmRebuild(true)}>
              ↺ Rebuild from the AI Coach order
            </button>
          )}
        </div>

        {tab === "edit" && (
          <div className="grid gap-6 lg:grid-cols-[300px_1fr] items-start">
            <aside className="lg:sticky lg:top-4">
              <SlideList
                plan={plan}
                activeId={activeId}
                onSelect={setActiveId}
                onMove={(id, d) => setPresentationPlan(moveSlide(plan, id, d))}
                onRemove={(id) => setPresentationPlan(removeSlide(plan, id))}
                addOptions={addOptions}
              />
            </aside>
            <section className="bg-white/60 border border-gray-200 rounded-2xl p-5 min-w-0">
              {active ? (
                <SlideEditor
                  key={active.id}
                  slide={active}
                  number={plan.slides.indexOf(active) + 1}
                  finding={activeFinding}
                  evidence={activeEvidence}
                  onChange={(s) => setPresentationPlan(updateSlide(plan, s.id, () => s))}
                />
              ) : (
                <p className="text-sm text-gray-500">Add a slide to start.</p>
              )}
            </section>
          </div>
        )}

        {tab === "preview" && <PlanPreview plan={plan} evidenceFor={evidenceFor} />}

        {tab === "speaking" && (
          <TextOutput
            title="My speaking points"
            hint="Your chosen talking points and your own comments, slide by slide. Use them as notes — not as a script to read."
            text={speaking}
            fileName={speakingPointsFileName(plan)}
          />
        )}

        {tab === "gamma" && (
          <TextOutput
            title="Gamma / Felo prompt"
            hint="Slide content, exact chart data and design instructions. Your talking points and comments are not included — they are for you to say."
            text={gamma}
          />
        )}
      </div>
    </main>
  );
}
