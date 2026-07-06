"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
import type { ResearchContext } from "@/lib/research-context";
import { DEFAULT_RESEARCH_CONTEXT } from "@/lib/research-context";
import type { PresentationBlueprint } from "@/lib/blueprint";
import type { NarrationReview } from "@/lib/review";
import type { SpeakerNotes } from "@/lib/speaker-notes";
import {
  clearStoredSession,
  loadStoredSession,
  storeSession,
} from "@/lib/session";

// ── Context shape ─────────────────────────────────────────────────────────────

export interface SessionContextValue {
  // Stage 0 — core data
  base: BaseAnalysis | null;
  fileName: string;
  causeColumns: string[];
  resultColumns: string[];

  // Derived — recomputed from core data
  allPivots: PivotTable[];
  findings: PresentationFinding[];

  // Stage 1 — manual finding selection (used on /findings page)
  selectedIds: Set<string>;

  // Coach stage — AI recommendation + ordered selection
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
  }, []);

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
    });
  }, [base, fileName, causeColumns, resultColumns, selectedIds, recommendedOrder, coachRec, researchContext, blueprint, review, speakerNotes]);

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
    clearStoredSession();
  }, []);

  const value: SessionContextValue = {
    base,
    fileName,
    causeColumns,
    resultColumns,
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
