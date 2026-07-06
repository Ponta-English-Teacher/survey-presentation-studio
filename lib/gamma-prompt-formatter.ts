import type { PresentationBlueprint, SlideBlueprint, ChartReadyData } from "./blueprint";

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(n: number, total: number): string {
  if (total === 0) return "—";
  return `${Math.round((n / total) * 100)}%`;
}

function formatChartData(data: ChartReadyData): string {
  if (!data) return "(no chart — text or title slide)";

  if (data.kind === "bar") {
    const lines = [`${data.displayLabel} (n=${data.total}):`];
    for (const [label, count] of Object.entries(data.data)) {
      lines.push(`  ${label}: ${count} (${pct(count, data.total)})`);
    }
    return lines.join("\n");
  }

  if (data.kind === "multi_bar") {
    const lines: string[] = [];
    for (const col of data.data) {
      lines.push(`${col.displayLabel} (n=${data.total}):`);
      for (const [label, count] of Object.entries(col.counts)) {
        lines.push(`  ${label}: ${count} (${pct(count, data.total)})`);
      }
    }
    return lines.join("\n");
  }

  if (data.kind === "ranked_bar") {
    const lines = [
      `Ranking: ${data.rankedHighest} (highest) → ${data.rankedLowest} (lowest)`,
    ];
    for (let i = 0; i < data.data.length; i++) {
      const col = data.data[i];
      const rank = i === 0 ? " [HIGHEST]" : i === data.data.length - 1 ? " [LOWEST]" : "";
      lines.push(`${col.displayLabel}${rank} (n=${data.total}):`);
      for (const [label, count] of Object.entries(col.counts)) {
        lines.push(`  ${label}: ${count} (${pct(count, data.total)})`);
      }
    }
    return lines.join("\n");
  }

  if (data.kind === "grouped_bar") {
    const warn =
      data.balance === "very_limited"
        ? " [VERY SMALL GROUPS — interpret with caution]"
        : data.balance === "uneven"
        ? " [uneven group sizes]"
        : "";
    const lines = [
      `${data.causeDisplayLabel} × ${data.resultDisplayLabel} (n=${data.grand})${warn}`,
    ];
    for (let ri = 0; ri < data.rowLabels.length; ri++) {
      const rowTotal = data.rowTotals[ri];
      lines.push(`  ${data.rowLabels[ri]} (n=${rowTotal}):`);
      for (let ci = 0; ci < data.colLabels.length; ci++) {
        const count = data.cells[ri][ci];
        lines.push(
          `    ${data.colLabels[ci]}: ${count} (${pct(count, rowTotal)})`
        );
      }
    }
    return lines.join("\n");
  }

  return "(data not available)";
}

// ── Per-slide formatter ───────────────────────────────────────────────────────

function formatSlide(slide: SlideBlueprint): string {
  const bar = "─".repeat(60);
  const typeLabel = slide.slideType.replace(/_/g, " ").toUpperCase();
  const lines: string[] = [
    bar,
    `SLIDE ${slide.slideNumber} — ${typeLabel}`,
    bar,
    `Title: ${slide.slideTitle}`,
    `Purpose: ${slide.slidePurpose}`,
  ];

  if (slide.slideQuestion) {
    lines.push(`Question this slide answers: ${slide.slideQuestion}`);
  }

  lines.push(`Key message: ${slide.keyMessage}`);
  lines.push(`Recommended visual: ${slide.recommendedVisual}`);

  if (slide.chartReadyData) {
    lines.push(``, `Chart data (use exactly as given — do not change any numbers):`);
    lines.push(formatChartData(slide.chartReadyData));
  }

  lines.push(``, `Layout: ${slide.layoutSuggestion}`);
  lines.push(`Design: ${slide.designInstruction}`);

  return lines.join("\n");
}

// ── Main export ───────────────────────────────────────────────────────────────

export function formatGammaPrompt(blueprint: PresentationBlueprint): string {
  const bar = "═".repeat(60);
  const lines: string[] = [
    bar,
    "GAMMA / FELO PRESENTATION BRIEF",
    bar,
    "",
    "INSTRUCTIONS FOR AI (Gamma / Felo):",
    "1. Create slides from this blueprint exactly as specified.",
    "2. Do NOT invent, estimate, or change any numbers.",
    "3. Do NOT reorder the slides.",
    "4. Do NOT add content that is not listed here.",
    "5. Every chart must use the exact data provided — no placeholders.",
    "6. Use clean, academic presentation design.",
    "7. Do NOT add speaker notes or narration text to the slides.",
    "",
    bar,
    "PRESENTATION OVERVIEW",
    bar,
    "",
    `Title: ${blueprint.presentationTitle}`,
    `Story: ${blueprint.overallStory}`,
    `Total slides: ${blueprint.slides.length}`,
    "",
  ];

  for (const slide of blueprint.slides) {
    lines.push(formatSlide(slide));
    lines.push("");
  }

  return lines.join("\n");
}
