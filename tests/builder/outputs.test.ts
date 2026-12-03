import { describe, expect, it } from "vitest";
import { formatPresentationPrompt, formatSpeakingPoints, speakingPointsFileName } from "../../lib/presentation-builder/outputs";
import { updateSlide } from "../../lib/presentation-builder/plan";
import { planSetup } from "./helpers";

const COMMENT = "PRIVATE: I was surprised because my brother never exercises.";

function edited() {
  const { plan, evidenceFor } = planSetup();
  const id = plan.slides.find((s) => s.kind === "finding" && s.ref?.kind === "comparison")!.id;
  const p = updateSlide(plan, id, (s) => ({
    ...s,
    comment: COMMENT,
    points: s.points.map((pt, i) => ({ ...pt, selected: i === 0, text: i === 0 ? "My edited first point (70% vs 50%)." : pt.text })),
  }));
  return { plan: p, evidenceFor, id };
}

describe("speaking points", () => {
  it("contain only the selected points, in order, plus the student's comment", () => {
    const { plan, id } = edited();
    const text = formatSpeakingPoints(plan);
    const slide = plan.slides.find((s) => s.id === id)!;
    expect(text).toContain("My edited first point (70% vs 50%).");
    expect(text).toContain(`★ My comment: ${COMMENT}`);
    for (const p of slide.points.slice(1)) expect(text).not.toContain(p.text);
    expect(text).toContain("★ My comment: (not written yet)");
    expect(text.startsWith("SPEAKING POINTS — Exercise habits of university students")).toBe(true);
  });

  it("follow the slide order (they are derived from the plan, so they stay in sync)", () => {
    const { plan } = edited();
    const text = formatSpeakingPoints(plan);
    const positions = plan.slides.map((s) => text.indexOf(`— ${s.title}`));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("have a safe file name", () => {
    expect(speakingPointsFileName(planSetup().plan)).toBe("Exercise-habits-of-university-students-speaking-points.txt");
  });
});

describe("Gamma / Felo prompt", () => {
  const { plan, evidenceFor } = edited();
  const prompt = formatPresentationPrompt(plan, evidenceFor);

  it("contains every slide, exact chart data and design instructions", () => {
    expect(prompt).toContain(`Create exactly ${plan.slides.length} slides, in this order.`);
    expect(prompt).toContain("Grouped (clustered) bar chart");
    expect(prompt).toContain("Male | 10 | 10 | 7 | 70.0% | 3 | 30.0%");
    expect(prompt).toContain("Bar chart, bars in scale order (do not sort)");
    expect(prompt).toMatch(/Design: clean, modern/);
  });

  it("never contains talking points, narration or the student's private comments", () => {
    expect(prompt).not.toContain(COMMENT);
    expect(prompt).not.toContain("PRIVATE");
    for (const s of plan.slides) for (const p of s.points) expect(prompt).not.toContain(p.text);
    expect(prompt).toMatch(/Do not add speaker notes or narration/);
  });

  it("does not ask for a limitations slide", () => {
    expect(prompt).toMatch(/no limitations slide/);
    expect(prompt).not.toMatch(/SLIDE \d+ — LIMITATION/);
  });
});
