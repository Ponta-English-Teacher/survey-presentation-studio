import type { PivotTable, GroupBalance } from "@/lib/csv";
import { getDisplayLabel } from "@/lib/display";

interface Props {
  table: PivotTable;
}

// ── Visual config per balance tier ────────────────────────────────────────────

const BADGE: Record<GroupBalance, { cls: string; label: string; icon: string }> =
  {
    balanced: {
      cls: "bg-green-100 text-green-800 border-green-200",
      label: "Balanced groups",
      icon: "✓",
    },
    uneven: {
      cls: "bg-yellow-100 text-yellow-800 border-yellow-200",
      label: "Uneven groups",
      icon: "~",
    },
    very_limited: {
      cls: "bg-red-100 text-red-800 border-red-200",
      label: "Very limited group",
      icon: "!",
    },
  };

const FOOTER: Record<GroupBalance, string> = {
  balanced: "bg-green-50 border-green-100 text-green-900",
  uneven: "bg-yellow-50 border-yellow-100 text-yellow-900",
  very_limited: "bg-red-50 border-red-100 text-red-900",
};

// ── Component ─────────────────────────────────────────────────────────────────

export default function PivotTableView({ table }: Props) {
  const {
    colA,
    colB,
    rowLabels,
    colLabels,
    cells,
    rowTotals,
    colTotals,
    grand,
    meta,
  } = table;

  const { balance, explanation } = meta;
  const badge = BADGE[balance];

  // Rows / cols with only 1–2 respondents get a subtle tint (very_limited only).
  const tinyRows =
    balance === "very_limited"
      ? new Set(rowLabels.filter((_, i) => rowTotals[i] <= 2))
      : new Set<string>();
  const tinyCols =
    balance === "very_limited"
      ? new Set(colLabels.filter((_, i) => colTotals[i] <= 2))
      : new Set<string>();

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-4 flex-wrap">
        <h3 className="font-semibold text-gray-800">
          <span className="text-indigo-700">{getDisplayLabel(colA)}</span>
          <span className="text-gray-400 mx-2">×</span>
          <span className="text-emerald-700">{getDisplayLabel(colB)}</span>
        </h3>
        <span
          className={`inline-flex items-center gap-1.5 text-xs border px-2.5 py-1 rounded-full whitespace-nowrap font-medium ${badge.cls}`}
        >
          <span aria-hidden="true">{badge.icon}</span>
          {badge.label}
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto p-4">
        <table className="text-sm border-collapse min-w-full">
          <thead>
            <tr>
              <th className="text-left text-gray-400 font-medium p-2 border-b border-gray-200 whitespace-nowrap">
                {getDisplayLabel(colA)} ╲ {getDisplayLabel(colB)}
              </th>
              {colLabels.map((cLabel) => (
                <th
                  key={cLabel}
                  className={`text-center font-medium p-2 border-b border-gray-200 whitespace-nowrap ${
                    tinyCols.has(cLabel)
                      ? "bg-red-50 text-red-800"
                      : "text-gray-700"
                  }`}
                >
                  {cLabel}
                </th>
              ))}
              <th className="text-center text-gray-400 font-medium p-2 border-b border-gray-200 bg-gray-50 whitespace-nowrap">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rowLabels.map((rLabel, ri) => {
              const isTiny = tinyRows.has(rLabel);
              return (
                <tr
                  key={rLabel}
                  className={isTiny ? "bg-red-50" : "hover:bg-gray-50"}
                >
                  <td
                    className={`p-2 border-b border-gray-100 font-medium whitespace-nowrap ${
                      isTiny ? "text-red-800" : "text-gray-700"
                    }`}
                  >
                    {rLabel}
                  </td>
                  {colLabels.map((_, ci) => (
                    <td
                      key={ci}
                      className="p-2 border-b border-gray-100 text-center text-gray-700 tabular-nums"
                    >
                      {cells[ri][ci]}
                    </td>
                  ))}
                  <td className="p-2 border-b border-gray-100 text-center font-semibold text-gray-500 bg-gray-50 tabular-nums">
                    {rowTotals[ri]}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50">
              <td className="p-2 text-gray-500 font-medium">Total</td>
              {colTotals.map((ct, ci) => (
                <td
                  key={ci}
                  className="p-2 text-center font-semibold text-gray-500 tabular-nums"
                >
                  {ct}
                </td>
              ))}
              <td className="p-2 text-center font-bold text-gray-800 tabular-nums">
                {grand}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Interpretation footer */}
      <div
        className={`px-5 py-3 border-t text-xs leading-relaxed ${FOOTER[balance]}`}
      >
        {explanation}
      </div>
    </div>
  );
}
