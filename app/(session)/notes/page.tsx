"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import type { SpeakerNotes, SpeakerNote } from "@/lib/speaker-notes";
import CoachView from "@/components/notes/SpeakerNotesView";

export default function NotesPage() {
  const {
    base,
    blueprint,
    coachRec,
    review,
    researchContext,
    speakerNotes,
    setSpeakerNotes,
  } = useSession();

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localNotes, setLocalNotes] = useState<SpeakerNote[]>([]);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | null>(null);
  const [showRegenerateWarning, setShowRegenerateWarning] = useState(false);

  // Ref always holds the latest localNotes to avoid stale closures in debounce
  const localNotesRef = useRef<SpeakerNote[]>([]);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Guards
  if (!base) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No survey data found. Please upload a CSV first.
          </p>
          <Link
            href="/"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Upload
          </Link>
        </div>
      </main>
    );
  }

  if (!blueprint || !review) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            {!blueprint
              ? "No presentation blueprint found. Please complete the Presentation step first."
              : "No presentation review found. Please complete the Review step first."}
          </p>
          <Link
            href={!blueprint ? "/builder" : "/review"}
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            {!blueprint ? "← Presentation Blueprint" : "← Presentation Review"}
          </Link>
        </div>
      </main>
    );
  }

  const generate = useCallback(async () => {
    if (!blueprint || !coachRec || !review) return;
    setGenerating(true);
    setError(null);
    setShowRegenerateWarning(false);

    try {
      const res = await fetch("/api/generate-speaker-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          researchContext,
          presentationStory: coachRec.presentationStory,
          blueprint,
          review,
          totalRespondents: base.totalRespondents,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unexpected error");

      const result = data as SpeakerNotes;
      setSpeakerNotes(result);
      localNotesRef.current = result.notes;
      setLocalNotes(result.notes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setGenerating(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blueprint, coachRec, review, researchContext, base]);

  // Initialize from cache on mount, or auto-generate if no cache
  useEffect(() => {
    if (speakerNotes) {
      localNotesRef.current = speakerNotes.notes;
      setLocalNotes(speakerNotes.notes);
    } else {
      generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced note edit: update ref + state immediately, persist to session after 500ms
  function handleNoteEdit(pdfPageNumber: number, value: string) {
    const updated = localNotesRef.current.map((note) =>
      note.pdfPageNumber === pdfPageNumber
        ? { ...note, editedNarration: value }
        : note
    );
    localNotesRef.current = updated;
    setLocalNotes(updated);
    setSaveStatus("saving");

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      setSpeakerNotes({ notes: localNotesRef.current });
      setSaveStatus("saved");

      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = setTimeout(() => setSaveStatus(null), 3000);
    }, 500);
  }

  // Show warning if student has edited notes; otherwise regenerate directly
  function handleRegenerateRequest() {
    const hasEdits = localNotesRef.current.some((n) => n.editedNarration !== null);
    if (hasEdits) {
      setShowRegenerateWarning(true);
    } else {
      void generate();
    }
  }

  // Confirmed regeneration: clear edits and re-run generation
  function handleRegenerateConfirm() {
    localNotesRef.current = [];
    setLocalNotes([]);
    void generate();
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">Presentation Coach</h1>
          <p className="text-gray-500 text-sm">
            Edit your notes, rehearse each slide, and prepare to present.
          </p>
        </header>

        {generating && (
          <div className="bg-white border border-gray-200 rounded-xl p-10 flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-gray-700">
                Preparing your coaching notes…
              </p>
              <p className="text-xs text-gray-400">
                This usually takes 15–25 seconds.
              </p>
            </div>
          </div>
        )}

        {error && !generating && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
            <p className="text-sm text-red-700">{error}</p>
            <button
              onClick={() => void generate()}
              className="text-sm font-medium text-red-600 hover:text-red-800 transition-colors"
            >
              Try again →
            </button>
          </div>
        )}

        {localNotes.length > 0 && !generating && (
          <CoachView
            notes={localNotes}
            blueprint={blueprint}
            review={review}
            onEdit={handleNoteEdit}
            onRegenerateRequest={handleRegenerateRequest}
            showRegenerateWarning={showRegenerateWarning}
            onRegenerateConfirm={handleRegenerateConfirm}
            onRegenerateCancel={() => setShowRegenerateWarning(false)}
            generating={generating}
            saveStatus={saveStatus}
          />
        )}
      </div>
    </main>
  );
}
