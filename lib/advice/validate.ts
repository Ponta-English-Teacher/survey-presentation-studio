/**
 * Checks the AI's advice against the data. Sentences whose numbers do not
 * match the data (or that claim causes / dismiss the data) are removed and
 * logged — never replaced with template text.
 */
import { addTexts, emptyIndex, indexComparison, indexQuestion, mergeIndexes, type EvidenceIndex } from "../presentation-coach/claims";
import { checkStatement, classifyStatement } from "../presentation-coach/guard";
import type { AdviceFinding, AdviceRequest, AdviceResult, FindingKind, RawAdvice, WrittenEvidence } from "./types";

const KINDS: FindingKind[] = ["contrast", "comparison", "tendency", "unexpected", "hypothesis", "written"];
const VERDICTS = ["supported", "partly supported", "not supported", "mixed", "cannot be evaluated", "no hypothesis"] as const;
const MAX_TEXT = 600;

function clean(t: unknown): string {
  return typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) : "";
}

/** Everything the advice may cite: all questions, all calculated comparisons, the research context. */
export function adviceEvidence(req: AdviceRequest): EvidenceIndex {
  const c = req.context;
  const ctx = addTexts(emptyIndex(), [c.topic, c.researchQuestion, c.hypothesis]);
  ctx.masks.push(c.topic, c.researchQuestion, c.hypothesis);
  ctx.values.push(req.respondents, req.questions.length);
  return mergeIndexes(
    ctx,
    ...req.questions.map((q) => indexQuestion(q)),
    ...req.comparisons.map((cmp) => addTexts(indexComparison(cmp.summary), cmp.lines))
  );
}

export function validateAdvice(
  raw: Partial<RawAdvice> | null | undefined,
  req: AdviceRequest,
  meta: { source: "ai" | "mock"; model: string; now?: Date; usage?: AdviceResult["usage"] }
): AdviceResult {
  const evidence = adviceEvidence(req);
  const removed: AdviceResult["removed"] = [];
  const check = (text: unknown, where: string): string => {
    const t = clean(text);
    if (!t) return "";
    const r = checkStatement(t, evidence);
    if (!r.ok) {
      removed.push({ where, text: t, reason: r.reason ?? "invalid" });
      return "";
    }
    return t;
  };

  const questionIds = new Set(req.questions.map((q) => q.id));
  const comparisonIds = new Set(req.comparisons.map((c) => c.id));
  const findings: AdviceFinding[] = [];

  (raw?.findings ?? []).forEach((f, i) => {
    const where = `finding ${i + 1}`;
    const title = clean(f?.title);
    if (!title) return;
    const evidenceLines = (f.evidence ?? []).map((e) => check(e, `${where} evidence`)).filter(Boolean);
    const say = (f.whatWeCanSay ?? [])
      .map((s) => ({ s, text: check(s?.text, `${where} what we can say`) }))
      .filter((x) => x.text)
      .map((x) => ({ kind: classifyStatement(x.s.kind, x.text), text: x.text }));
    const discussion = (f.discussion ?? []).map((d) => check(d, `${where} discussion`)).filter(Boolean);
    const graphs = [...new Set((f.graphs ?? []).map((g) => clean(g)).filter((g) => questionIds.has(g) || comparisonIds.has(g)))];

    let written: WrittenEvidence | null = null;
    const w = f.writtenAnswers;
    const wq = w ? req.questions.find((q) => q.id === clean(w.questionId) && q.type === "open_ended") : undefined;
    if (w && wq) {
      const responses = wq.responses ?? [];
      const idx = [...new Set((w.responseIds ?? []).map((r) => Number(String(r).replace(/^R/i, "")) - 1))].filter(
        (n) => Number.isInteger(n) && n >= 0 && n < responses.length
      );
      if (idx.length > 0) {
        written = {
          questionId: wq.id,
          question: wq.header,
          theme: clean(w.theme),
          count: idx.length,
          total: responses.length,
          quotes: [...new Set(idx.map((n) => responses[n]))].slice(0, 4),
        };
        if (!graphs.includes(wq.id)) graphs.push(wq.id);
      }
    }

    if (evidenceLines.length === 0 && say.length === 0 && !written) {
      removed.push({ where, text: title, reason: "nothing left after checking" });
      return;
    }
    findings.push({
      title,
      kind: KINDS.includes(f.kind as FindingKind) ? (f.kind as FindingKind) : "tendency",
      evidence: evidenceLines,
      whatWeCanSay: say,
      discussion,
      graphs,
      written,
    });
  });

  const verdict = VERDICTS.find((v) => v === raw?.hypothesis?.verdict) ?? (req.context.hypothesis ? "mixed" : "no hypothesis");
  return {
    source: meta.source,
    model: meta.model,
    generatedAt: (meta.now ?? new Date()).toISOString(),
    fingerprint: req.fingerprint,
    overview: check(raw?.overview, "overview"),
    hypothesis: { verdict, explanation: check(raw?.hypothesis?.explanation, "hypothesis") },
    findings,
    comparisons: req.comparisons.map((c) => ({ id: c.id, groupHeader: c.groupHeader, targetHeader: c.targetHeader, groups: c.groups })),
    removed,
    usage: meta.usage,
  };
}
