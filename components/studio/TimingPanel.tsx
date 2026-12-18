"use client";

import { useRef, useState } from "react";
import AccessCodeForm from "@/components/AccessCodeForm";
import { useSession } from "@/components/shell/SessionProvider";
import { LEVELS, validLevel, withPlan, type Deck, type Level } from "@/lib/studio/deck";
import {
  DEFAULT_DURATION,
  DURATIONS,
  estimateLength,
  slideRole,
  slideTargets,
  speakingTime,
  validDuration,
  type Duration,
} from "@/lib/studio/duration";
import type { LevelResult } from "@/lib/studio/level";
import { applyFittedNarration } from "@/lib/studio/language";
import { graphLabels } from "@/lib/studio/graphLabels";

const selectClass =
  "text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-300";
const smallBtn =
  "text-xs px-2 py-1 rounded border border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-30";

/** Length and level pickers, used before building and in the Studio. */
export function DurationLevelPicker({
  duration,
  level,
  onDuration,
  onLevel,
}: {
  duration: Duration;
  level: Level;
  onDuration: (d: Duration) => void;
  onLevel: (l: Level) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="space-y-1">
        <span className="block text-xs font-medium text-gray-600">
          Presentation length
        </span>
        <select
          className={selectClass}
          value={duration}
          onChange={(e) => onDuration(validDuration(Number(e.target.value)))}
          aria-label="Presentation length"
        >
          {DURATIONS.map((d) => (
            <option key={d} value={d}>
              {d} minutes (about {d * 100} words)
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1">
        <span className="block text-xs font-medium text-gray-600">
          English level of the narration
        </span>
        <select
          className={selectClass}
          value={level}
          onChange={(e) => onLevel(validLevel(e.target.value))}
          aria-label="English level of the narration"
        >
          {(Object.keys(LEVELS) as Level[]).map((l) => (
            <option key={l} value={l}>
              {LEVELS[l]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * "Presentation length": the target length and level, how long the narration
 * is now, and one optional AI request that writes every slide's narration to
 * fit (meaningful points, interpretation and transitions; numbers checked).
 */
export function TimingPanel({
  deck,
  latest,
  onChange,
  onRebuild,
}: {
  deck: Deck;
  latest: { current: Deck | null };
  onChange: (d: Deck) => void;
  onRebuild: (duration: Duration, level: Level) => void;
}) {
  const { dataset } = useSession();
  const running = useRef(false);
  const duration = deck.plan?.duration ?? DEFAULT_DURATION;
  const level = deck.plan?.level ?? validLevel(deck.level);
  const [confirm, setConfirm] = useState(false);
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needAccess, setNeedAccess] = useState(false);
  const [result, setResult] = useState<LevelResult | null>(null);
  const [undo, setUndo] = useState<Deck | null>(null);

  const est = estimateLength(deck.slides, duration);
  const slidesFor = deck.plan?.slidesFor;

  async function generate() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    setConfirm(false);
    try {
      const targets = slideTargets(deck.slides, duration);
      const body = {
        level,
        duration,
        slides: deck.slides.map((s, n) => ({
          title: s.title,
          bullets: s.layout === "title" ? [s.subtitle ?? ""].filter(Boolean) : s.bullets,
          narration: s.narration,
          groups: dataset && s.graph ? graphLabels(dataset, s.graph).groups : [],
          role: slideRole(s, n, deck.slides.length),
          target: targets[n],
          ...(n < deck.slides.length - 1
            ? { next: deck.slides[n + 1].title.slice(0, 200) }
            : {}),
        })),
      };
      const res = await fetch("/api/narration-level", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.status === 401 && data.code === "access_required")
        return setNeedAccess(true);
      if (!res.ok)
        throw new Error(data.error ?? "The AI could not answer. Please try again.");
      setNeedAccess(false);
      const r = data as LevelResult;
      if (r.narrations.length !== deck.slides.length)
        throw new Error("The answer did not match your slides. Nothing was changed.");
      const now = latest.current ?? deck;
      setUndo(now);
      onChange(
        applyFittedNarration(
          now,
          deck.slides,
          r.narrations,
          r.level,
          r.kept.map((k) => k.index),
        ),
      );
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The AI could not answer. Please try again.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3" data-testid="timing-panel">
      <div>
        <p className="text-sm font-semibold text-gray-800">Presentation length</p>
        <p className="text-xs text-gray-500">
          Spoken English is about 100 words a minute. “Generate narration” writes
          the narration of every slide to fit your length and level: the most
          meaningful numbers, what they may mean, and a short link to the next
          slide. Numbers are checked against each slide. One AI request; you can
          edit everything afterwards.
        </p>
      </div>
      <DurationLevelPicker
        duration={duration}
        level={level}
        onDuration={(d) => onChange(withPlan(deck, { duration: d }))}
        onLevel={(l) => onChange(withPlan(deck, { level: l }))}
      />
      <p className="text-sm text-gray-700" data-testid="length-estimate">
        Narration now: {est.words} words, about {speakingTime(est.words)} —
        target {duration}:00 ({est.target} words).{" "}
        {est.fit === "long" && (
          <span className="text-amber-700">Too long for {duration} minutes.</span>
        )}
        {est.fit === "short" && (
          <span className="text-amber-700">Shorter than {duration} minutes.</span>
        )}
        {est.fit === "ok" && <span className="text-emerald-700">Fits.</span>}
      </p>
      {slidesFor !== duration && (
        <div className="text-xs text-amber-800 space-y-1.5">
          <p>
            {slidesFor
              ? `Your slides were chosen for ${slidesFor} minutes.`
              : "Your slides were made before you chose a length."}{" "}
            Rebuild them to choose the findings that fit {duration} minutes
            (your slide edits will be replaced).
          </p>
          {confirmRebuild ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                className={`${smallBtn} text-red-700 border-red-200`}
                onClick={() => {
                  setConfirmRebuild(false);
                  onRebuild(duration, level);
                }}
              >
                Yes, rebuild for {duration} minutes
              </button>
              <button type="button" className={smallBtn} onClick={() => setConfirmRebuild(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className={smallBtn} onClick={() => setConfirmRebuild(true)}>
              Rebuild slides for {duration} minutes
            </button>
          )}
        </div>
      )}
      {!!deck.plan?.omitted.length && slidesFor === duration && (
        <p className="text-xs text-gray-500">
          Left out to fit {slidesFor} minutes (you can add a slide for any of
          them, or choose a longer presentation): {deck.plan.omitted.join("; ")}.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {confirm ? (
          <>
            <span className="text-xs text-gray-600">
              Write the narration of all {deck.slides.length} slides for{" "}
              {duration} minutes at {level}? Your current narration is used as
              the draft and can be restored with Undo.
            </span>
            <button
              type="button"
              onClick={generate}
              className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Yes, generate
            </button>
            <button type="button" onClick={() => setConfirm(false)} className={smallBtn}>
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirm(true)}
            className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {busy
              ? "Generating… (up to a minute)"
              : `Generate narration for ${duration} minutes (${level})`}
          </button>
        )}
        {undo && !busy && (
          <button
            type="button"
            className={smallBtn}
            onClick={() => {
              onChange({ ...undo, lang: latest.current?.lang, plan: latest.current?.plan ?? undo.plan });
              setUndo(null);
              setResult(null);
            }}
          >
            Undo
          </button>
        )}
      </div>
      {needAccess && <AccessCodeForm compact onSuccess={generate} />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <div className="text-xs text-gray-600 space-y-1">
          {result.source === "mock" ? (
            <p className="text-amber-800">
              Practice mode — no AI was used: long narrations were shortened
              and empty slides got a simple sentence and a link to the next slide.
            </p>
          ) : (
            <p className="text-emerald-700">
              Narration written for {duration} minutes at {LEVELS[result.level]}.
            </p>
          )}
          {result.kept.map((k) => (
            <p key={k.index}>
              Slide {k.index + 1} kept as it was: {k.reason}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
