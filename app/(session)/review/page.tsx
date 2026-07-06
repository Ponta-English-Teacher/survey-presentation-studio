"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import { pdfToImages } from "@/lib/pdf-to-images";
import type { NarrationReview } from "@/lib/review";
import ReviewView from "@/components/review/ReviewView";

export default function ReviewPage() {
  const {
    base,
    blueprint,
    coachRec,
    researchContext,
    review,
    setReview,
  } = useSession();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [converting, setConverting] = useState(false);
  const [convertProgress, setConvertProgress] = useState({ current: 0, total: 0 });
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Guard: no CSV
  if (!base) {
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

  if (!blueprint) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3 px-4">
          <p className="text-gray-600 text-sm">
            No presentation blueprint found. Please complete the Presentation step first.
          </p>
          <Link href="/builder" className="inline-block text-sm font-medium text-blue-600 hover:text-blue-800">
            ← Presentation Blueprint
          </Link>
        </div>
      </main>
    );
  }

  async function handleAnalyze() {
    if (!pdfFile || !blueprint || !coachRec) return;
    setError(null);

    // Phase 1: convert PDF pages to images
    setConverting(true);
    setConvertProgress({ current: 0, total: 0 });
    let images: string[];
    try {
      images = await pdfToImages(pdfFile, (current, total) =>
        setConvertProgress({ current, total })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not convert PDF.");
      setConverting(false);
      return;
    }
    setConverting(false);

    // Phase 2: API review call
    setReviewing(true);
    try {
      const res = await fetch("/api/review-presentation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images,
          blueprint,
          presentationStory: coachRec.presentationStory,
          researchContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unexpected error");
      setReview(data as NarrationReview);
      setPdfFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setReviewing(false);
    }
  }

  const busy = converting || reviewing;

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-gray-900">Presentation Review</h1>
          <p className="text-gray-500 text-sm">
            Upload your final PDF from Gamma or Felo. The AI will compare each
            slide to your blueprint and flag anything that needs attention.
          </p>
        </header>

        {/* PDF upload area — shown when no active review or when re-uploading */}
        {!review && !busy && (
          <div
            className="bg-white border-2 border-dashed border-gray-200 rounded-xl p-10 flex flex-col items-center gap-4 cursor-pointer hover:border-blue-300 transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-500 text-2xl">
              ↑
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-gray-800">
                {pdfFile ? pdfFile.name : "Click to upload your presentation PDF"}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Export from Gamma or Felo, then upload the PDF here.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPdfFile(f);
              }}
            />
            {pdfFile && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleAnalyze();
                }}
                className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
              >
                Analyze slides →
              </button>
            )}
          </div>
        )}

        {/* Phase 1: PDF conversion progress */}
        {converting && (
          <div className="bg-white border border-gray-200 rounded-xl p-10 flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-gray-700">Converting PDF pages…</p>
              {convertProgress.total > 0 && (
                <p className="text-xs text-gray-400">
                  Page {convertProgress.current} of {convertProgress.total}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Phase 2: AI review in progress */}
        {reviewing && (
          <div className="bg-white border border-gray-200 rounded-xl p-10 flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-gray-700">
                AI is reviewing your slides…
              </p>
              <p className="text-xs text-gray-400">
                Matching each slide to the blueprint. This usually takes 20–40 seconds.
              </p>
            </div>
          </div>
        )}

        {/* Error */}
        {error && !busy && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
            <p className="text-sm text-red-700">{error}</p>
            <button
              onClick={() => setError(null)}
              className="text-sm font-medium text-red-600 hover:text-red-800 transition-colors"
            >
              Try again →
            </button>
          </div>
        )}

        {/* Review results */}
        {review && !busy && (
          <ReviewView
            review={review}
            onReupload={() => {
              setPdfFile(null);
              setError(null);
            }}
            showUploadArea={pdfFile !== null || (!pdfFile && !review)}
          />
        )}

        {/* Re-upload option when review exists */}
        {review && !busy && (
          <div className="border border-gray-200 rounded-xl bg-white px-5 py-4 space-y-3">
            <p className="text-sm font-medium text-gray-700">Upload a new version</p>
            <p className="text-xs text-gray-500">
              If you have revised your slides, upload the updated PDF to re-run the review.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="file"
                accept=".pdf"
                className="text-xs text-gray-600 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPdfFile(f);
                }}
              />
              {pdfFile && (
                <button
                  onClick={handleAnalyze}
                  className="px-4 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Re-analyze →
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
