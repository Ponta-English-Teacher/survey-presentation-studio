"use client";

/**
 * Slide language, narration language, Japanese level and furigana. Changing a
 * setting never uses the AI; only the button does, and only for what has not
 * been made yet.
 */
import { useRef, useState } from "react";
import AccessCodeForm from "@/components/AccessCodeForm";
import type { SurveyDataset } from "@/lib/engine";
import type { Deck, Level } from "@/lib/studio/deck";
import { JA_LEVELS, LANGUAGES, langOf, usesJapanese, withLang, type LangData, type Language } from "@/lib/studio/language";
import { applyTranslation, hasWork, pendingWork, usesPlaceholders } from "@/lib/studio/pending";
import type { TranslateResult } from "@/lib/studio/translate";
import { createSingleFlight } from "@/lib/studio/singleFlight";

const select = "text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-300";
const small = "text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700";

export function LanguagePanel({ dataset, deck, latest, onChange }: { dataset: SurveyDataset; deck: Deck; latest: { current: Deck | null }; onChange: (d: Deck) => void }) {
  const lang = langOf(deck);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);
  const [problems, setProblems] = useState<TranslateResult["problems"]>([]);
  const [replaced, setReplaced] = useState<LangData["narrationJa"] | null>(null);
  const once = useRef(createSingleFlight()).current;

  const set = (patch: Partial<LangData>) => {
    setConfirm(false);
    setError(null);
    onChange(withLang(deck, patch));
  };
  const work = usesJapanese(lang) ? pendingWork(dataset, deck) : null;
  const pending = !!work && hasWork(work);
  const parts = work
    ? [
        work.texts.length && `${work.texts.length} slide texts`,
        work.labels.length && `${work.labels.length} graph labels`,
        work.narrations.length && `${work.narrations.length} narrations`,
        work.annotate.length && `furigana for ${work.annotate.length} narrations`,
        work.furigana && work.narrations.length && "with furigana",
      ].filter(Boolean)
    : [];

  const generate = () =>
    once(async () => {
      const now = latest.current;
      if (!now) return;
      const body = pendingWork(dataset, now);
      if (!hasWork(body)) return;
      setBusy(true);
      setError(null);
      setConfirm(false);
      setProblems([]);
      try {
        const res = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && data.code === "access_required") return setNeedAccess(true);
        if (!res.ok) throw new Error(data.error ?? "The AI could not answer. Please try again.");
        setNeedAccess(false);
        const current = latest.current;
        if (!current) return;
        const applied = applyTranslation(dataset, current, data as TranslateResult);
        const before = langOf(current).narrationJa;
        const old = Object.fromEntries((data as TranslateResult).narrations.flatMap((n) => (before[n.id]?.[body.jaLevel] ? [[n.id, before[n.id]]] : [])));
        setReplaced(Object.keys(old).length ? old : null);
        setProblems(applied.problems);
        onChange(applied.deck);
      } catch (e) {
        setError(`${e instanceof Error ? e.message : "The AI could not answer."} Nothing you already had was changed.`);
      } finally {
        setBusy(false);
      }
    });

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
      <p className="text-sm font-semibold text-gray-800">Presentation language</p>
      <div className="flex flex-wrap gap-4">
        {(["slide", "narration"] as const).map((key) => (
          <label key={key} className="space-y-1">
            <span className="block text-xs font-medium text-gray-600">{key === "slide" ? "Slide language" : "Narration language"}</span>
            <select className={select} value={lang[key]} onChange={(e) => set({ [key]: e.target.value as Language })}>
              {(Object.keys(LANGUAGES) as Language[]).map((l) => (
                <option key={l} value={l}>
                  {LANGUAGES[l]}
                </option>
              ))}
            </select>
          </label>
        ))}
        {lang.narration !== "en" && (
          <label className="space-y-1">
            <span className="block text-xs font-medium text-gray-600">Japanese narration level</span>
            <select className={select} value={lang.jaLevel} onChange={(e) => set({ jaLevel: e.target.value as Level })}>
              {(Object.keys(JA_LEVELS) as Level[]).map((l) => (
                <option key={l} value={l}>
                  {JA_LEVELS[l]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {lang.narration !== "en" && (
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={lang.furigana} onChange={(e) => set({ furigana: e.target.checked })} />
          Add Furigana to Japanese Narration
        </label>
      )}
      {usesJapanese(lang) && (
        <div className="space-y-2">
          {pending ? (
            <p className="text-xs text-gray-500">Not made yet: {parts.join(", ")}. One AI request makes all of it; translations you already have are reused.</p>
          ) : (
            <p className="text-xs text-emerald-700">Everything for these settings is ready. Switching does not use the AI.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {pending &&
              (confirm ? (
                <>
                  <span className="text-xs text-gray-600">Use one AI request now?</span>
                  <button type="button" onClick={generate} className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">
                    Yes, prepare
                  </button>
                  <button type="button" onClick={() => setConfirm(false)} className={small}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => setConfirm(true)} className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-emerald-300 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
                  {busy ? "Preparing… (this can take a few minutes)" : "Prepare Japanese"}
                </button>
              ))}
            {replaced && !busy && (
              <button
                type="button"
                className={small}
                onClick={() => {
                  onChange(withLang(deck, { narrationJa: { ...lang.narrationJa, ...replaced } }));
                  setReplaced(null);
                }}
              >
                Undo new Japanese narration
              </button>
            )}
          </div>
        </div>
      )}
      {usesPlaceholders(deck) && <p className="text-xs text-amber-800">Practice mode — no AI was used. Text marked 【練習】 is a placeholder, not a translation.</p>}
      {needAccess && <AccessCodeForm compact onSuccess={generate} />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {problems.length > 0 && (
        <div className="text-xs text-amber-800 space-y-1" role="alert">
          <p className="font-semibold">These could not be used and are still missing:</p>
          {problems.map((p, i) => (
            <p key={i}>
              {p.what}: {p.reason}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
