"use client";

import { useState } from "react";

/**
 * Shown when an AI feature needs the classroom access code. Everything else
 * in the app works without it.
 */
export default function AccessCodeForm({
  onSuccess,
  role = "student",
  compact = false,
}: {
  onSuccess: () => void;
  role?: "student" | "teacher";
  compact?: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "That code did not work.");
      setCode("");
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`rounded-xl border border-amber-200 bg-amber-50 ${compact ? "p-3" : "p-4"} space-y-2`}>
      <p className="text-sm font-semibold text-amber-900">
        {role === "teacher" ? "Teacher access code" : "Enter your class access code to use the AI"}
      </p>
      {role === "student" && <p className="text-xs text-amber-800">Your teacher will give you the code. You only need to enter it once on this device.</p>}
      <div className="flex gap-2">
        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          aria-label={role === "teacher" ? "Teacher access code" : "Class access code"}
          className="flex-1 min-w-0 text-sm border border-amber-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-amber-300"
        />
        <button
          type="submit"
          disabled={busy || !code.trim()}
          className="text-sm font-semibold px-4 py-2 rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
        >
          {busy ? "Checking…" : "Continue"}
        </button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
