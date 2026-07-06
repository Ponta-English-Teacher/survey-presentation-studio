// Types shared between the API route and the UI.

export interface CoachRecommendedItem {
  findingId: string;
  displayTitle: string;
  reason: string;
}

export interface CoachSkippedItem {
  findingId: string;
  reason: string;
}

export interface CoachRec {
  /** The single narrative thread that answers (or honestly confronts) the research question. */
  presentationStory: string;
  recommendations: CoachRecommendedItem[];
  skipped: CoachSkippedItem[];
}
