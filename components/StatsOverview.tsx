interface Props {
  fileName: string;
  totalRespondents: number;
  headers: string[];
  categoricalColumns: string[];
}

export default function StatsOverview({
  fileName,
  totalRespondents,
  headers,
  categoricalColumns,
}: Props) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h2 className="text-lg font-semibold text-gray-800 truncate">
          {fileName}
        </h2>
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-3 gap-3">
        <Tile value={totalRespondents} label="Respondents" color="blue" />
        <Tile value={headers.length} label="Columns" color="purple" />
        <Tile
          value={categoricalColumns.length}
          label="Categorical"
          color="green"
        />
      </div>

      {/* Column list */}
      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
          All columns
        </h3>
        <div className="flex flex-wrap gap-2">
          {headers.map((col) => (
            <span
              key={col}
              className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                categoricalColumns.includes(col)
                  ? "bg-green-100 text-green-800"
                  : "bg-gray-100 text-gray-500"
              }`}
              title={
                categoricalColumns.includes(col)
                  ? "Detected as categorical"
                  : "Not categorical"
              }
            >
              {col}
            </span>
          ))}
        </div>
      </div>

      {/* Categorical list */}
      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
          Detected categorical columns
        </h3>
        {categoricalColumns.length === 0 ? (
          <p className="text-sm text-gray-400">
            None detected — try a CSV with repeated-value columns (e.g. Likert
            scales, yes/no, multiple choice).
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categoricalColumns.map((col) => (
              <span
                key={col}
                className="text-xs px-2.5 py-1 rounded-full bg-green-100 text-green-800 font-medium"
              >
                {col}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Tile({
  value,
  label,
  color,
}: {
  value: number;
  label: string;
  color: "blue" | "purple" | "green" | "orange";
}) {
  const styles = {
    blue: "bg-blue-50 text-blue-700",
    purple: "bg-purple-50 text-purple-700",
    green: "bg-green-50 text-green-700",
    orange: "bg-orange-50 text-orange-700",
  };
  return (
    <div className={`${styles[color]} rounded-lg p-4`}>
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs font-medium mt-0.5 opacity-80">{label}</p>
    </div>
  );
}
