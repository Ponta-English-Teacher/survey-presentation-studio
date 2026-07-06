"use client";

import { useState } from "react";

export default function ClassroomNotice() {
  const [open, setOpen] = useState(true);

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-blue-100/60 transition-colors"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 font-semibold text-blue-800 text-sm">
          <span aria-hidden="true">💡</span>
          Classroom Survey Reminder
        </span>
        <span className="text-blue-400 text-xs select-none" aria-hidden="true">
          {open ? "▲ hide" : "▼ show"}
        </span>
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-2 text-sm text-blue-900 leading-relaxed border-t border-blue-200/60">
          <p className="pt-3">
            This app is designed for classroom surveys with a relatively small
            number of respondents.
          </p>
          <p>
            The goal is to identify interesting patterns, practice interpreting
            data, and communicate findings responsibly.
          </p>
          <p>
            Results should be discussed as{" "}
            <strong>possible tendencies</strong> rather than as proof.
          </p>
          <p>
            Unexpected or inconclusive results are also{" "}
            <strong>valuable research findings</strong>.
          </p>
        </div>
      )}
    </div>
  );
}
