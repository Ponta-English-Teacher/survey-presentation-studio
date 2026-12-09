/**
 * Saving and opening a project as a JSON file on the student's own computer
 * (no accounts, no cloud storage). Opening a project restores everything,
 * including AI advice and narration work, without any AI request.
 */
import type { BaseAnalysis } from "./csv";
import type { OverrideMap } from "./engine/types";
import type { AdviceResult } from "./advice/types";
import type { NarrationWork } from "./advice/narration";
import { MAX_CHOSEN, type ChosenComparison, type DisplaySetting } from "./advice/comparisons";
import { normalizeDeck, type Deck } from "./studio/deck";
import type { ResearchContext } from "./research-context";
import { DEFAULT_RESEARCH_CONTEXT } from "./research-context";

export const PROJECT_APP = "survey-presentation-studio";
export const PROJECT_VERSION = 1;

export interface ProjectFile {
  app: typeof PROJECT_APP;
  version: number;
  savedAt: string;
  fileName: string;
  /** The survey data (CSV contents). */
  base: BaseAnalysis;
  /** Question-type corrections. */
  overrides: OverrideMap;
  researchContext: ResearchContext;
  /** AI advice, including the comparisons it refers to. */
  advice: AdviceResult | null;
  /** The student's comments, AI feedback and edited narration, by finding number. */
  narrations: Record<string, NarrationWork>;
  /** Comparisons the students chose in the Data Explorer for the AI advice. */
  chosenComparisons: ChosenComparison[];
  /** Comparisons the students saved (whether or not they are used for the AI). */
  savedComparisons: ChosenComparison[];
  /** Graph settings per comparison (display only). */
  comparisonDisplays: Record<string, DisplaySetting>;
  /** Presentation Studio slides (titles, bullets, narration, graphs). */
  presentation: Deck | null;
}

export interface ProjectState {
  base: BaseAnalysis;
  fileName: string;
  overrides: OverrideMap;
  researchContext: ResearchContext;
  advice: AdviceResult | null;
  narrations: Record<string, NarrationWork>;
  chosenComparisons: ChosenComparison[];
  savedComparisons: ChosenComparison[];
  comparisonDisplays: Record<string, DisplaySetting>;
  presentation: Deck | null;
}

export function exportProject(state: ProjectState, now = new Date()): string {
  const file: ProjectFile = { app: PROJECT_APP, version: PROJECT_VERSION, savedAt: now.toISOString(), ...state };
  return JSON.stringify(file, null, 2);
}

export function projectFileName(state: Pick<ProjectState, "fileName" | "researchContext">, now = new Date()): string {
  const name = (state.researchContext.topic || state.fileName.replace(/\.csv$/i, "") || "survey")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return `${name || "survey"}-project-${now.toISOString().slice(0, 10)}.json`;
}

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

function validNarrations(x: unknown): Record<string, NarrationWork> {
  if (!isObject(x)) return {};
  const out: Record<string, NarrationWork> = {};
  for (const [k, v] of Object.entries(x)) {
    if (!isObject(v)) continue;
    out[k] = {
      comment: typeof v.comment === "string" ? v.comment : "",
      narration: typeof v.narration === "string" ? v.narration : "",
      feedback: isObject(v.feedback) ? (v.feedback as unknown as NarrationWork["feedback"]) : null,
    };
  }
  return out;
}

function validChosen(x: unknown, max = MAX_CHOSEN): ChosenComparison[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter((c): c is ChosenComparison => isObject(c) && typeof c.groupHeader === "string" && typeof c.targetHeader === "string")
    .slice(0, max)
    .map((c) => ({ groupHeader: c.groupHeader, targetHeader: c.targetHeader }));
}

function validDisplays(x: unknown): Record<string, DisplaySetting> {
  if (!isObject(x)) return {};
  const out: Record<string, DisplaySetting> = {};
  for (const [k, v] of Object.entries(x)) {
    if (isObject(v)) out[k] = { chart: v.chart === "grouped" ? "grouped" : "stacked", combine: v.combine === true };
  }
  return out;
}

/** Reads a saved project, or throws an Error with a message for the student. */
export function importProject(text: string): ProjectState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not a saved project (it is not valid JSON).");
  }
  if (!isObject(data) || data.app !== PROJECT_APP) throw new Error("This file is not a Survey Presentation Studio project.");
  if (typeof data.version !== "number" || data.version > PROJECT_VERSION) throw new Error("This project was saved by a newer version of the app.");
  const base = data.base;
  if (!isObject(base) || !Array.isArray(base.headers) || !Array.isArray(base.rows)) throw new Error("The survey data in this project is missing.");
  const advice = isObject(data.advice) && Array.isArray(data.advice.findings) ? (data.advice as unknown as AdviceResult) : null;
  return {
    base: base as unknown as BaseAnalysis,
    fileName: typeof data.fileName === "string" ? data.fileName : "survey.csv",
    overrides: isObject(data.overrides) ? (data.overrides as OverrideMap) : {},
    researchContext: isObject(data.researchContext) ? { ...DEFAULT_RESEARCH_CONTEXT, ...(data.researchContext as Partial<ResearchContext>) } : DEFAULT_RESEARCH_CONTEXT,
    advice,
    narrations: advice ? validNarrations(data.narrations) : {},
    chosenComparisons: validChosen(data.chosenComparisons),
    savedComparisons: validChosen(data.savedComparisons, 200),
    comparisonDisplays: validDisplays(data.comparisonDisplays),
    presentation: normalizeDeck(data.presentation),
  };
}
