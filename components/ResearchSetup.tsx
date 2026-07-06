"use client";

const CAUSE_KEYWORDS = [
  "gender",
  "part time",
  "live by yourself",
  "age",
  "grade",
  "year",
  "major",
];

const RESULT_KEYWORDS = [
  "spend",
  "money",
  "satisfaction",
  "preference",
  "opinion",
  "frequency",
  "time",
  "amount",
  "score",
];

interface Props {
  categoricalColumns: string[];
  causeColumns: string[];
  resultColumns: string[];
  pivotCount: number;
  onCauseToggle: (col: string, checked: boolean) => void;
  onResultToggle: (col: string, checked: boolean) => void;
}

export default function ResearchSetup({
  categoricalColumns,
  causeColumns,
  resultColumns,
  pivotCount,
  onCauseToggle,
  onResultToggle,
}: Props) {
  if (categoricalColumns.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-6 text-gray-500 text-sm">
        No categorical columns were detected — cannot set up research variables.
      </div>
    );
  }

  const selfOverlapCount = causeColumns.filter((c) =>
    resultColumns.includes(c)
  ).length;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
      {/* Explanation */}
      <p className="text-sm text-gray-700 bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 leading-relaxed">
        Choose what might <strong>explain a difference</strong> as{" "}
        <span className="text-indigo-700 font-semibold">cause variables</span>,
        and what you want to <strong>compare</strong> as{" "}
        <span className="text-emerald-700 font-semibold">
          result variables
        </span>
        . Pivot tables are only generated for cause × result pairs — not for
        two causes or two results together.
      </p>

      {/* Two checkbox groups */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <ColumnGroup
          title="Cause Variables"
          description="What might explain a difference"
          color="indigo"
          columns={categoricalColumns}
          selected={causeColumns}
          autoKeywords={CAUSE_KEYWORDS}
          onToggle={onCauseToggle}
        />
        <ColumnGroup
          title="Result / Outcome Variables"
          description="What you want to compare"
          color="emerald"
          columns={categoricalColumns}
          selected={resultColumns}
          autoKeywords={RESULT_KEYWORDS}
          onToggle={onResultToggle}
        />
      </div>

      {/* Summary bar */}
      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100 text-sm">
        <Pill count={causeColumns.length} label="cause" color="indigo" />
        <span className="text-gray-400 font-bold">×</span>
        <Pill count={resultColumns.length} label="result" color="emerald" />
        <span className="text-gray-400">=</span>
        <span className="font-semibold text-gray-800">
          {pivotCount} pivot table{pivotCount !== 1 ? "s" : ""}
        </span>
        {selfOverlapCount > 0 && pivotCount === 0 && (
          <span className="text-xs text-orange-600">
            (all selected columns are in both groups — no valid pairs)
          </span>
        )}
        {causeColumns.length === 0 && (
          <span className="text-xs text-gray-400">
            — select at least one cause variable
          </span>
        )}
        {causeColumns.length > 0 && resultColumns.length === 0 && (
          <span className="text-xs text-gray-400">
            — select at least one result variable
          </span>
        )}
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ColumnGroup({
  title,
  description,
  color,
  columns,
  selected,
  autoKeywords,
  onToggle,
}: {
  title: string;
  description: string;
  color: "indigo" | "emerald";
  columns: string[];
  selected: string[];
  autoKeywords: string[];
  onToggle: (col: string, checked: boolean) => void;
}) {
  const headerCls =
    color === "indigo"
      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";
  const autoBadgeCls =
    color === "indigo"
      ? "bg-indigo-100 text-indigo-600"
      : "bg-emerald-100 text-emerald-600";
  const checkCls =
    color === "indigo" ? "accent-indigo-600" : "accent-emerald-600";

  return (
    <div className="space-y-2">
      <div className={`rounded-lg border px-3 py-2 ${headerCls}`}>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs opacity-70 mt-0.5">{description}</p>
      </div>
      <ul className="space-y-1.5 pl-1">
        {columns.map((col) => {
          const isChecked = selected.includes(col);
          const isAuto = autoKeywords.some((kw) =>
            col.toLowerCase().includes(kw)
          );
          return (
            <li key={col}>
              <label className="flex items-center gap-2.5 cursor-pointer group">
                <input
                  type="checkbox"
                  className={`w-4 h-4 flex-shrink-0 ${checkCls}`}
                  checked={isChecked}
                  onChange={(e) => onToggle(col, e.target.checked)}
                />
                <span
                  className="text-sm text-gray-700 group-hover:text-gray-900 truncate"
                  title={col}
                >
                  {col}
                </span>
                {isAuto && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0 ${autoBadgeCls}`}
                    title="Auto-detected by keyword"
                  >
                    auto
                  </span>
                )}
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Pill({
  count,
  label,
  color,
}: {
  count: number;
  label: string;
  color: "indigo" | "emerald";
}) {
  const cls =
    color === "indigo"
      ? "bg-indigo-50 text-indigo-700"
      : "bg-emerald-50 text-emerald-700";
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}>
      {count} {label}
    </span>
  );
}
