// Stage 6: Presentation Coach — final speaker notes in PDF (speaking) order

export interface SpeakerNote {
  pdfPageNumber: number;
  matchedBlueprintSlideNumber: number | null;
  aiNarration: string;            // AI-generated continuous narration passage
  editedNarration: string | null; // student's edited version; null = use aiNarration
  tips: string[];                 // 2–4 slide-specific delivery coaching tips
}

export interface SpeakerNotes {
  notes: SpeakerNote[];  // ordered by pdfPageNumber = final speaking order
}
