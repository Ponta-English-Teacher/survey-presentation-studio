/**
 * Practice mode (no AI): a small, clearly labelled example built only from the
 * app's own calculations. It is never used to fill gaps in real AI advice.
 */
import type { AdviceRequest, RawAdvice } from "./types";

export function mockAdvice(req: AdviceRequest): RawAdvice {
  const findings: RawAdvice["findings"] = [];
  for (const c of req.comparisons.slice(0, 3)) {
    findings.push({
      title: `"${c.targetHeader}" differs between groups of "${c.groupHeader}"`,
      kind: "comparison",
      evidence: c.lines.slice(1, 3),
      whatWeCanSay: [
        { kind: "observation", text: `In our survey, answers to "${c.targetHeader}" were different for each group of "${c.groupHeader}".` },
        { kind: "interpretation", text: "One possible explanation is that these groups have different experiences." },
      ],
      discussion: ["Why might these groups answer differently?"],
      graphs: [c.id],
      writtenAnswers: null,
    });
  }
  for (const q of req.questions.filter((x) => x.highlights.length > 0).slice(0, 3)) {
    findings.push({
      title: `What our respondents said about "${q.header}"`,
      kind: "tendency",
      evidence: q.highlights.slice(0, 2),
      whatWeCanSay: [{ kind: "observation", text: `Our data shows a clear pattern in answers to "${q.header}".` }],
      discussion: ["Is this what you expected?"],
      graphs: [q.id],
      writtenAnswers: null,
    });
  }
  return {
    overview: "Practice mode: this is an example built from your numbers without AI. With the AI turned on, you will get real advice about what is interesting in your data.",
    hypothesis: { verdict: req.context.hypothesis ? "mixed" : "no hypothesis", explanation: "" },
    findings,
  };
}
