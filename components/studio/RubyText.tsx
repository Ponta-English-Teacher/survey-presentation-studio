import { annotate, type Reading } from "@/lib/studio/furigana";

/** Japanese text with furigana as HTML ruby. Rendered as React elements, never as raw HTML. */
export function RubyText({ text, readings }: { text: string; readings: Reading[] | null }) {
  const segments = readings ? annotate(text, readings).segments : null;
  if (!segments) return <>{text}</>;
  return (
    <>
      {segments.map((s, i) =>
        s.r ? (
          <ruby key={i}>
            {s.t}
            <rp>（</rp>
            <rt>{s.r}</rt>
            <rp>）</rp>
          </ruby>
        ) : (
          <span key={i}>{s.t}</span>
        ),
      )}
    </>
  );
}
