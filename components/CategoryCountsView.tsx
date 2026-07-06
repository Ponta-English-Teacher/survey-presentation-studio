import { getDisplayLabel } from "@/lib/display";

interface Props {
  column: string;
  counts: Record<string, number>;
  total: number;
}

export default function CategoryCountsView({ column, counts, total }: Props) {
  const entries = Object.entries(counts);
  const max = entries.reduce((m, [, v]) => Math.max(m, v), 0);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <h3 className="font-semibold text-gray-800 mb-4">{getDisplayLabel(column)}</h3>
      <div className="space-y-2.5">
        {entries.map(([label, count]) => {
          const pct = total > 0 ? ((count / total) * 100).toFixed(1) : "0.0";
          const barWidth = max > 0 ? (count / max) * 100 : 0;
          return (
            <div key={label} className="flex items-center gap-3">
              <span
                className="text-sm text-gray-600 w-44 truncate flex-shrink-0"
                title={label}
              >
                {label}
              </span>
              <div className="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                <div
                  className="bg-blue-400 h-full rounded-full transition-all duration-300"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              <span className="text-sm font-medium text-gray-700 w-8 text-right flex-shrink-0">
                {count}
              </span>
              <span className="text-xs text-gray-400 w-12 text-right flex-shrink-0">
                {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
