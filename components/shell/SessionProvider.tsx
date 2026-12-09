"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BaseAnalysis, PivotTable } from "@/lib/csv";
import {
  classifyPivotTables,
  computePivotTablesCrossed,
} from "@/lib/csv";
import type { PresentationFinding } from "@/lib/findings";
import { discoverFindings } from "@/lib/findings";
import type { CoachRec } from "@/lib/coach";
import type { AdviceResult } from "@/lib/advice/types";
import type { NarrationWork } from "@/lib/advice/narration";
import { MAX_CHOSEN, sameChosen, type ChosenComparison, type DisplaySetting } from "@/lib/advice/comparisons";
import type { ProjectState } from "@/lib/project";
import type { Deck } from "@/lib/studio/deck";
import type { ResearchContext } from "@/lib/research-context";
import { DEFAULT_RESEARCH_CONTEXT } from "@/lib/research-context";
import type { PresentationBlueprint } from "@/lib/blueprint";
import type { NarrationReview } from "@/lib/review";
import type { SpeakerNotes } from "@/lib/speaker-notes";
import { buildDataset, describeSurvey } from "@/lib/engine";
import type { OverrideMap, QuestionOverride, SurveyDataset, SurveyProfile } from "@/lib/engine";
import type { FindingRef, SelectedFinding } from "@/lib/explorer/findings";
import { buildFinding, findingId, moveFinding as moveInList, refreshFindings } from "@/lib/explorer/findings";
import {
  clearStoredSession,
  datasetIdentity,
  loadStoredSession,
  STORAGE_KEY,
  storeSession,
} from "@/lib/session";

// ── Context shape ─────────────────────────────────────────────────────────────

export interface SessionContextValue {
  // Stage 0 — core data
  base: BaseAnalysis | null;
  fileName: string;
  causeColumns: string[];
  resultColumns: string[];

  // Analysis engine (Phase 2) — derived from base + overrides
  overrides: OverrideMap;
  dataset: SurveyDataset | null;
  profile: SurveyProfile | null;
  /** Data Explorer selections in presentation order, with evidence recomputed from the current data. */
  selectedFindings: SelectedFinding[];

  // Derived — recomputed from core data (legacy findings, used by the current AI Coach)
  allPivots: PivotTable[];
  findings: PresentationFinding[];

  // Stage 1 — manual finding selection (used on /findings page)
  selectedIds: Set<string>;

  /** AI Presentation Advice about the whole survey, kept until the student asks again. */
  advice: AdviceResult | null;
  /** The student's narration work for each finding of the current advice (by finding number). */
  narrations: Record<string, NarrationWork>;
  /** Comparisons the students chose in the Data Explorer for the AI advice. */
  chosenComparisons: ChosenComparison[];
  /** Comparisons the students saved in the Data Explorer (kept even if not used for the AI). */
  savedComparisons: ChosenComparison[];
  /** Graph settings per comparison (key: pairKey). */
  comparisonDisplays: Record<string, DisplaySetting>;
  /** Presentation Studio slides (built from the advice, then edited by the students). */
  presentation: Deck | null;

  // Legacy coach state — still read by the old Builder/Review/Notes until Phase 4
  coachRec: CoachRec | null;
  recommendedOrder: string[];   // ordered finding IDs; authoritative for Stage 2+

  // Research context
  researchContext: ResearchContext;

  // Stage 4 — Presentation Blueprint
  blueprint: PresentationBlueprint | null;

  // Stage 5 — Presentation Review
  review: NarrationReview | null;

  // Stage 6 — Speaker Notes
  speakerNotes: SpeakerNotes | null;

  // Actions
  setBase: (base: BaseAnalysis, fileName: string) => void;
  setCauseColumns: (cols: string[]) => void;
  setResultColumns: (cols: string[]) => void;
  /** Sets (or with null, clears) the manual correction for one question. */
  setOverride: (header: string, override: QuestionOverride | null) => void;
  addFinding: (ref: FindingRef) => void;
  removeFinding: (id: string) => void;
  moveFinding: (id: string, delta: -1 | 1) => void;
  /** Replaces the selected findings with these, in this order (existing evidence is reused). */
  setFindingOrder: (refs: FindingRef[]) => void;
  /** New advice replaces the old one and its narration work. */
  setAdvice: (advice: AdviceResult | null) => void;
  setNarration: (key: string, work: NarrationWork) => void;
  /** Adds or removes a comparison for the AI advice (at most MAX_CHOSEN). */
  toggleChosenComparison: (c: ChosenComparison) => void;
  saveComparison: (c: ChosenComparison) => void;
  setComparisonDisplay: (key: string, d: DisplaySetting) => void;
  setPresentation: (deck: Deck | null) => void;
  /** Removes a saved comparison (and from the AI advice). */
  removeComparison: (c: ChosenComparison) => void;
  /** Restores a saved project (no AI request). */
  loadProject: (p: ProjectState) => void;
  toggleSelected: (id: string) => void;
  setCoachRec: (rec: CoachRec) => void;
  setRecommendedOrder: (ids: string[]) => void;
  setResearchContext: (ctx: ResearchContext) => void;
  setBlueprint: (b: PresentationBlueprint) => void;
  setReview: (r: NarrationReview) => void;
  setSpeakerNotes: (n: SpeakerNotes) => void;
  clearSession: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

// ── Provider ──────────────────────────────────────────────────────────────────

export default function SessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [base, setBaseState] = useState<BaseAnalysis | null>(null);
  const [fileName, setFileName] = useState("");
  const [causeColumns, setCauseColumnsState] = useState<string[]>([]);
  const [resultColumns, setResultColumnsState] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [coachRec, setCoachRecState] = useState<CoachRec | null>(null);
  const [recommendedOrder, setRecommendedOrderState] = useState<string[]>([]);
  const [researchContext, setResearchContextState] = useState<ResearchContext>(DEFAULT_RESEARCH_CONTEXT);
  const [blueprint, setBlueprintState] = useState<PresentationBlueprint | null>(null);
  const [review, setReviewState] = useState<NarrationReview | null>(null);
  const [speakerNotes, setSpeakerNotesState] = useState<SpeakerNotes | null>(null);
  const [overrides, setOverrides] = useState<OverrideMap>({});
  const [findingList, setFindingList] = useState<SelectedFinding[]>([]);
  const [advice, setAdviceState] = useState<AdviceResult | null>(null);
  const [narrations, setNarrations] = useState<Record<string, NarrationWork>>({});
  const [chosenComparisons, setChosenComparisons] = useState<ChosenComparison[]>([]);
  const [savedComparisons, setSavedComparisons] = useState<ChosenComparison[]>([]);
  const [comparisonDisplays, setComparisonDisplays] = useState<Record<string, DisplaySetting>>({});
  const [presentation, setPresentationState] = useState<Deck | null>(null);

  // Rehydrate from localStorage on first mount
  useEffect(() => {
    const stored = loadStoredSession();
    if (!stored) return;
    if (stored.base) setBaseState(stored.base);
    if (stored.fileName) setFileName(stored.fileName);
    if (stored.causeColumns?.length) setCauseColumnsState(stored.causeColumns);
    if (stored.resultColumns?.length) setResultColumnsState(stored.resultColumns);
    if (stored.selectedIds?.length) setSelectedIds(new Set(stored.selectedIds));
    if (stored.recommendedOrder?.length) setRecommendedOrderState(stored.recommendedOrder);
    if (stored.coachRec) setCoachRecState(stored.coachRec);
    if (stored.researchContext) setResearchContextState(stored.researchContext);
    if (stored.blueprint) setBlueprintState(stored.blueprint);
    if (stored.review) setReviewState(stored.review);
    if (stored.speakerNotes) setSpeakerNotesState(stored.speakerNotes);
    if (stored.overrides) setOverrides(stored.overrides);
    if (stored.selectedFindings?.length) setFindingList(stored.selectedFindings);
    if (stored.advice) setAdviceState(stored.advice);
    if (stored.narrations) setNarrations(stored.narrations);
    if (stored.chosenComparisons) setChosenComparisons(stored.chosenComparisons);
    if (stored.savedComparisons) setSavedComparisons(stored.savedComparisons);
    if (stored.comparisonDisplays) setComparisonDisplays(stored.comparisonDisplays);
    if (stored.presentation) setPresentationState(stored.presentation);
  }, []);

  // If another tab of the app loads a different dataset (or clears it), reload this tab so it never
  // shows, or writes back, the previous dataset.
  const identityRef = useRef("");
  identityRef.current = datasetIdentity(base, fileName);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      let next = "";
      try {
        const v = e.newValue ? JSON.parse(e.newValue) : null;
        next = datasetIdentity(v?.base, v?.fileName ?? "");
      } catch {
        return;
      }
      if (identityRef.current && next !== identityRef.current) window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Analysis engine: every column becomes a question; manual corrections applied.
  const dataset = useMemo<SurveyDataset | null>(
    () => (base ? buildDataset(base.headers, base.rows, overrides) : null),
    [base, overrides]
  );
  const profile = useMemo<SurveyProfile | null>(
    () => (dataset ? describeSurvey(dataset) : null),
    [dataset]
  );
  // Evidence is always recalculated from the current data, so it stays exact
  // after a question type is corrected.
  const selectedFindings = useMemo<SelectedFinding[]>(
    () => (dataset ? refreshFindings(dataset, findingList) : findingList),
    [dataset, findingList]
  );

  // Persist whenever storable state changes
  useEffect(() => {
    if (!base) return;
    storeSession({
      base,
      fileName,
      causeColumns,
      resultColumns,
      selectedIds: [...selectedIds],
      recommendedOrder,
      coachRec,
      researchContext,
      blueprint,
      review,
      speakerNotes,
      overrides,
      selectedFindings,
      advice,
      narrations,
      chosenComparisons,
      savedComparisons,
      comparisonDisplays,
      presentation,
    });
  }, [base, fileName, causeColumns, resultColumns, selectedIds, recommendedOrder, coachRec, researchContext, blueprint, review, speakerNotes, overrides, selectedFindings, advice, narrations, chosenComparisons, savedComparisons, comparisonDisplays, presentation]);

  // Derived values
  const allPivots = useMemo<PivotTable[]>(() => {
    if (!base || causeColumns.length === 0 || resultColumns.length === 0)
      return [];
    return classifyPivotTables(
      computePivotTablesCrossed(base.rows, causeColumns, resultColumns)
    );
  }, [base, causeColumns, resultColumns]);

  const findings = useMemo<PresentationFinding[]>(() => {
    if (!base) return [];
    return discoverFindings(base, allPivots, causeColumns, resultColumns);
  }, [base, allPivots, causeColumns, resultColumns]);

  // Actions
  const setBase = useCallback((newBase: BaseAnalysis, newFileName: string) => {
    setBaseState(newBase);
    setFileName(newFileName);
    setSelectedIds(new Set());
    setCoachRecState(null);
    setRecommendedOrderState([]);
    setBlueprintState(null);
    setReviewState(null);
    setSpeakerNotesState(null);
    setOverrides({});
    setFindingList([]);
    setAdviceState(null);
    setNarrations({});
    setChosenComparisons([]);
    setSavedComparisons([]);
    setComparisonDisplays({});
    setPresentationState(null);
    // A new dataset starts a new project: the previous topic, question and hypothesis are cleared too.
    setResearchContextState(DEFAULT_RESEARCH_CONTEXT);
  }, []);

  const setOverride = useCallback((header: string, override: QuestionOverride | null) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (override) next[header] = override;
      else delete next[header];
      return next;
    });
  }, []);

  const addFinding = useCallback(
    (ref: FindingRef) => {
      if (!dataset) return;
      const id = findingId(ref);
      setFindingList((prev) => (prev.some((f) => f.id === id) ? prev : [...prev, buildFinding(dataset, ref)]));
    },
    [dataset]
  );

  const removeFinding = useCallback((id: string) => {
    setFindingList((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const moveFinding = useCallback((id: string, delta: -1 | 1) => {
    setFindingList((prev) => moveInList(prev, id, delta));
  }, []);

  const setFindingOrder = useCallback(
    (refs: FindingRef[]) => {
      if (!dataset) return;
      setFindingList((prev) => {
        const byId = new Map(prev.map((f) => [f.id, f]));
        return refs.map((ref) => byId.get(findingId(ref)) ?? buildFinding(dataset, ref));
      });
    },
    [dataset]
  );

  const setAdvice = useCallback((a: AdviceResult | null) => {
    setAdviceState(a);
    setNarrations({});
  }, []);

  const setNarration = useCallback((key: string, work: NarrationWork) => {
    setNarrations((prev) => ({ ...prev, [key]: work }));
  }, []);

  const toggleChosenComparison = useCallback((c: ChosenComparison) => {
    setChosenComparisons((prev) =>
      prev.some((x) => sameChosen(x, c)) ? prev.filter((x) => !sameChosen(x, c)) : prev.length >= MAX_CHOSEN ? prev : [...prev, c]
    );
  }, []);

  const saveComparison = useCallback((c: ChosenComparison) => {
    setSavedComparisons((prev) => (prev.some((x) => sameChosen(x, c)) ? prev : [...prev, c]));
  }, []);

  const setComparisonDisplay = useCallback((key: string, d: DisplaySetting) => {
    setComparisonDisplays((prev) => ({ ...prev, [key]: d }));
  }, []);

  const setPresentation = useCallback((deck: Deck | null) => {
    setPresentationState(deck);
  }, []);

  const removeComparison = useCallback((c: ChosenComparison) => {
    setSavedComparisons((prev) => prev.filter((x) => !sameChosen(x, c)));
    setChosenComparisons((prev) => prev.filter((x) => !sameChosen(x, c)));
  }, []);

  const loadProject = useCallback((p: ProjectState) => {
    setBaseState(p.base);
    setFileName(p.fileName);
    setOverrides(p.overrides);
    setResearchContextState(p.researchContext);
    setAdviceState(p.advice);
    setNarrations(p.narrations);
    setChosenComparisons(p.chosenComparisons);
    setSavedComparisons(p.savedComparisons);
    setComparisonDisplays(p.comparisonDisplays);
    setPresentationState(p.presentation);
    setCauseColumnsState([]);
    setResultColumnsState([]);
    setSelectedIds(new Set());
    setCoachRecState(null);
    setRecommendedOrderState([]);
    setBlueprintState(null);
    setReviewState(null);
    setSpeakerNotesState(null);
    setFindingList([]);
  }, []);

  const setCauseColumns = useCallback((cols: string[]) => {
    setCauseColumnsState(cols);
    setCoachRecState(null);
    setRecommendedOrderState([]);
    setBlueprintState(null);
    setReviewState(null);
    setSpeakerNotesState(null);
  }, []);

  const setResultColumns = useCallback((cols: string[]) => {
    setResultColumnsState(cols);
    setCoachRecState(null);
    setRecommendedOrderState([]);
    setBlueprintState(null);
    setReviewState(null);
    setSpeakerNotesState(null);
  }, []);

  const toggleSelected = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Store AI recommendation and immediately set the recommended order from it
  const setCoachRec = useCallback((rec: CoachRec) => {
    setCoachRecState(rec);
    const ids = rec.recommendations.map((r) => r.findingId);
    setRecommendedOrderState(ids);
    setSelectedIds(new Set(ids));
    setBlueprintState(null);
    setReviewState(null);
    setSpeakerNotesState(null);
  }, []);

  // Student edits the order/selection on the coach page
  const setRecommendedOrder = useCallback((ids: string[]) => {
    setRecommendedOrderState(ids);
    setSelectedIds(new Set(ids));
  }, []);

  const setResearchContext = useCallback((ctx: ResearchContext) => {
    setResearchContextState(ctx);
  }, []);

  const setBlueprint = useCallback((b: PresentationBlueprint) => {
    setBlueprintState(b);
    setReviewState(null);
    setSpeakerNotesState(null);
  }, []);

  const setReview = useCallback((r: NarrationReview) => {
    setReviewState(r);
    setSpeakerNotesState(null);
  }, []);

  const setSpeakerNotes = useCallback((n: SpeakerNotes) => {
    setSpeakerNotesState(n);
  }, []);

  const clearSession = useCallback(() => {
    setBaseState(null);
    setFileName("");
    setCauseColumnsState([]);
    setResultColumnsState([]);
    setSelectedIds(new Set());
    setCoachRecState(null);
    setRecommendedOrderState([]);
    setResearchContextState(DEFAULT_RESEARCH_CONTEXT);
    setBlueprintState(null);
    setReviewState(null);
    setSpeakerNotesState(null);
    setOverrides({});
    setFindingList([]);
    setAdviceState(null);
    setNarrations({});
    setChosenComparisons([]);
    setSavedComparisons([]);
    setComparisonDisplays({});
    setPresentationState(null);
    clearStoredSession();
  }, []);

  const value: SessionContextValue = {
    base,
    fileName,
    causeColumns,
    resultColumns,
    overrides,
    dataset,
    profile,
    selectedFindings,
    advice,
    narrations,
    chosenComparisons,
    savedComparisons,
    comparisonDisplays,
    presentation,
    allPivots,
    findings,
    selectedIds,
    coachRec,
    recommendedOrder,
    researchContext,
    blueprint,
    review,
    speakerNotes,
    setBase,
    setCauseColumns,
    setResultColumns,
    setOverride,
    addFinding,
    removeFinding,
    moveFinding,
    setFindingOrder,
    setAdvice,
    setNarration,
    toggleChosenComparison,
    saveComparison,
    setComparisonDisplay,
    setPresentation,
    removeComparison,
    loadProject,
    toggleSelected,
    setCoachRec,
    setRecommendedOrder,
    setResearchContext,
    setBlueprint,
    setReview,
    setSpeakerNotes,
    clearSession,
  };

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}
