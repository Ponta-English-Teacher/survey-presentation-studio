import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { analyzeSurveyCsv } from "../../lib/engine";
import { buildAdviceRequest } from "../../lib/advice/request";
import { runAdvice } from "../../lib/advice/service";
import {
  addSlide,
  buildDeck,
  comparisonBullets,
  editSlide,
  moveSlide,
  normalizeDeck,
  removeSlide,
  stepSlide,
  visibleBullets,
  titleText,
  upgradeTitleSlide,
} from "../../lib/studio/deck";
import {
  isLevelRequest,
  narrationProblem,
  runLevel,
  validateLevel,
  type LevelRequest,
} from "../../lib/studio/level";
import { DEFAULT_RESEARCH_CONTEXT } from "../../lib/research-context";
import type { ChatClient } from "../../lib/presentation-coach/service";

const CTX = {
  ...DEFAULT_RESEARCH_CONTEXT,
  topic: "AI and English learning",
  researchQuestion: "How do students use AI?",
  hypothesis: "Frequent users trust AI more.",
};
const { dataset, profile } = analyzeSurveyCsv(
  readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"),
);
const YEAR = "Year of study";
const TRUST = "How much do you trust AI-generated English? (1–5)";
const CHECK = "How often do you check AI-generated answers?";
const mockCtx = {
  mode: "mock" as const,
  env: {},
  model: "practice",
  maxOutputTokens: 1000,
  createClient: () => {
    throw new Error("no AI in practice mode");
  },
};

async function practiceAdvice(
  chosen = [{ groupHeader: YEAR, targetHeader: TRUST }],
) {
  return runAdvice(buildAdviceRequest(dataset, profile, CTX, chosen), mockCtx);
}

describe("building the slides (no AI)", () => {
  it("makes title, research question, one slide per finding and a conclusion, with real graphs and exact evidence", async () => {
    const advice = await practiceAdvice();
    const deck = buildDeck({
      dataset,
      advice,
      researchContext: CTX,
      narrations: {},
      chosenComparisons: [{ groupHeader: YEAR, targetHeader: TRUST }],
      comparisonDisplays: {},
    });
    expect(deck.slides[0]).toMatchObject({
      layout: "title",
      title: "AI and English learning",
      subtitle: "How do students use AI?",
      presenter: "",
      date: "",
      bullets: [],
    });
    // The number of respondents is on the research question slide.
    expect(deck.slides[1].bullets).toEqual([
      "How do students use AI?",
      "Hypothesis: Frequent users trust AI more.",
      `Our survey: ${dataset.rows.length} respondents answered ${dataset.questions.filter((q) => q.type !== "metadata").length} questions`,
    ]);
    expect(deck.slides.at(-1)!.title).toBe("Conclusion");
    const findingSlides = deck.slides.slice(2, 2 + advice.findings.length);
    findingSlides.forEach((s, i) => {
      expect(s.title).toBe(advice.findings[i].title);
      expect(s.bullets).toEqual(advice.findings[i].evidence.slice(0, 4));
    });
    // The chosen comparison is the graph of the finding about it.
    expect(
      findingSlides.some(
        (s) =>
          s.graph?.kind === "comparison" &&
          s.graph.groupHeader === YEAR &&
          s.graph.targetHeader === TRUST,
      ),
    ).toBe(true);
  });

  it("uses the student's own narration when they wrote one", async () => {
    const advice = await practiceAdvice();
    const narrations = {
      "0": {
        comment: "x",
        feedback: null,
        narration: "My own words about this finding.",
      },
    };
    const deck = buildDeck({
      dataset,
      advice,
      researchContext: CTX,
      narrations,
      chosenComparisons: [],
      comparisonDisplays: {},
    });
    expect(deck.slides[2].narration).toBe("My own words about this finding.");
  });

  it("adds a slide with exact numbers for a chosen comparison the AI did not discuss", async () => {
    const advice = await practiceAdvice([]);
    const chosen = [{ groupHeader: YEAR, targetHeader: CHECK }];
    expect(
      advice.findings.some((f) =>
        f.graphs.some((g) =>
          advice.comparisons.find(
            (c) =>
              c.id === g && c.groupHeader === YEAR && c.targetHeader === CHECK,
          ),
        ),
      ),
    ).toBe(false);
    const deck = buildDeck({
      dataset,
      advice,
      researchContext: CTX,
      narrations: {},
      chosenComparisons: chosen,
      comparisonDisplays: {},
    });
    const s = deck.slides.find(
      (x) =>
        x.graph?.kind === "comparison" &&
        x.graph.groupHeader === YEAR &&
        x.graph.targetHeader === CHECK,
    )!;
    expect(s).toBeDefined();
    expect(s.title).toBe(`${CHECK} — by ${YEAR}`);
    // One bullet per group, with group size and exact counts/percentages.
    expect(s.bullets).toHaveLength(4);
    for (const b of s.bullets)
      expect(b).toMatch(/\(n = \d+\): .* \d+ of \d+ \(\d+\.\d%\)/);
  });

  it("states rating ends exactly, and uses Negative/Positive wording when the student chose three categories", async () => {
    const advice = await practiceAdvice([]);
    const chosen = [
      {
        groupHeader: "Would you recommend AI for English learning?",
        targetHeader: TRUST,
      },
    ];
    const key = `${chosen[0].groupHeader}\u0000${TRUST}`;
    const plain = buildDeck({
      dataset,
      advice,
      researchContext: CTX,
      narrations: {},
      chosenComparisons: chosen,
      comparisonDisplays: {},
    });
    const combined = buildDeck({
      dataset,
      advice,
      researchContext: CTX,
      narrations: {},
      chosenComparisons: chosen,
      comparisonDisplays: { [key]: { chart: "grouped", combine: true } },
    });
    const find = (d: typeof plain) =>
      d.slides.find(
        (x) =>
          x.graph?.kind === "comparison" &&
          x.graph.targetHeader === TRUST &&
          x.graph.groupHeader === chosen[0].groupHeader,
      );
    const p = find(plain)!;
    const c = find(combined)!;
    // Either the AI's finding covers it (its checked evidence is used), or the app adds the slide with exact bullets.
    expect(p).toBeDefined();
    if (p.bullets[0].includes("(n = ")) {
      expect(p.bullets[0]).toMatch(/rated 4 or 5 \d+ of \d+/);
      expect(c.bullets[0]).toMatch(/positive \(4\+5\) \d+ of \d+/);
    }
  });
});

describe("bullets for a chosen comparison", () => {
  it("are exact, with group sizes; three-category wording follows the student's graph setting", () => {
    const c = {
      groupHeader: "Would you recommend AI for English learning?",
      targetHeader: TRUST,
    };
    const plain = comparisonBullets(dataset, c);
    const three = comparisonBullets(dataset, c, {
      chart: "grouped",
      combine: true,
    });
    expect(plain.length).toBeGreaterThan(1);
    expect(plain[0]).toMatch(
      /^.+ \(n = \d+\): rated 4 or 5 \d+ of \d+ \(\d+\.\d%\); rated 1 or 2 \d+ of \d+ \(\d+\.\d%\)$/,
    );
    expect(three[0]).toMatch(
      /positive \(4\+5\) \d+ of \d+ .*negative \(1\+2\) \d+ of \d+/,
    );
    // Same counts either way: only the wording changes.
    expect(plain[0].match(/\d+ of \d+/g)).toEqual(
      three[0].match(/\d+ of \d+/g),
    );
  });
});

describe("the title slide (no AI)", () => {
  it("uses the topic, else the research question, else the main finding — never a generic title when there is content", () => {
    expect(
      titleText("students' part-time jobs", "How do jobs affect spending?", [
        "Students with jobs spend more on food",
      ]),
    ).toEqual({
      title: "Students' part-time jobs",
      subtitle: "How do jobs affect spending?",
    });
    expect(
      titleText("", "Does personal contact relate to impressions of China?", [
        "Contact goes with more positive impressions",
      ]),
    ).toEqual({
      title: "Does personal contact relate to impressions of China?",
      subtitle: "Contact goes with more positive impressions",
    });
    expect(
      titleText(undefined, "  ", [
        "Most students trust AI only partly.",
        "Frequent users trust it more",
      ]),
    ).toEqual({
      title: "Most students trust AI only partly",
      subtitle: "Frequent users trust it more",
    });
    expect(
      titleText("Impressions of China", "", [
        "Contact goes with more positive impressions",
      ]),
    ).toEqual({
      title: "Impressions of China",
      subtitle: "Contact goes with more positive impressions",
    });
    expect(titleText("", "", [])).toEqual({
      title: "Findings from Our Survey",
      subtitle: "",
    });
  });
  it("without a research question, the survey slide still gives the number of respondents", async () => {
    const advice = await practiceAdvice();
    const deck = buildDeck({
      dataset,
      advice,
      researchContext: {
        ...CTX,
        topic: "",
        researchQuestion: "",
        hypothesis: "",
      },
      narrations: {},
      chosenComparisons: [],
      comparisonDisplays: {},
    });
    expect(deck.slides[0].title).toBe(
      advice.findings[0].title.replace(/[.]+$/, ""),
    );
    expect(deck.slides[1].title).toBe("About Our Survey");
    expect(deck.slides[1].bullets[0]).toMatch(
      /^Our survey: \d+ respondents answered \d+ questions$/,
    );
  });
  it("keeps edited title-slide fields when saved and reopened", () => {
    const d = normalizeDeck({
      slides: [
        {
          layout: "title",
          title: "T",
          subtitle: "S",
          presenter: "Group 3",
          date: "9 Dec",
        },
        { title: "x", subtitle: "ignored" },
      ],
    })!;
    expect(d.slides[0]).toMatchObject({
      layout: "title",
      subtitle: "S",
      presenter: "Group 3",
      date: "9 Dec",
    });
    expect(d.slides[1].layout).toBeUndefined();
    expect(d.slides[1].subtitle).toBeUndefined();
    expect(
      editSlide(d, 0, { subtitle: "New", presenter: "Me", date: "Today" })
        .slides[0],
    ).toMatchObject({ subtitle: "New", presenter: "Me", date: "Today" });
  });
});

describe("slides built before the title-slide update", () => {
  it("get a meaningful title slide, and the respondents line moves to the next slide", () => {
    const old = normalizeDeck({
      slides: [
        {
          title: "Our Survey Results",
          bullets: ["A survey of 17 respondents"],
        },
        { title: "Our Research Question", bullets: ["Does contact matter?"] },
        { title: "Conclusion" },
      ],
    })!;
    const up = upgradeTitleSlide(old, {
      title: "Contact and impressions of China",
      subtitle: "Does contact matter?",
    });
    expect(up.slides[0]).toMatchObject({
      layout: "title",
      title: "Contact and impressions of China",
      subtitle: "Does contact matter?",
      bullets: [],
    });
    expect(up.slides[1].bullets).toEqual([
      "Does contact matter?",
      "Our survey: 17 respondents",
    ]);
    // A topic title the student already had is kept.
    const withTopic = normalizeDeck({
      slides: [
        { title: "My topic", bullets: ["A survey of 17 respondents"] },
        { title: "x" },
      ],
    })!;
    expect(
      upgradeTitleSlide(withTopic, { title: "Other", subtitle: "Sub" })
        .slides[0].title,
    ).toBe("My topic");
    // New decks and edited first slides are left alone.
    expect(upgradeTitleSlide(up, { title: "X", subtitle: "Y" })).toBe(up);
    const edited = normalizeDeck({
      slides: [{ title: "Intro", bullets: ["Hello"] }],
    })!;
    expect(upgradeTitleSlide(edited, { title: "X", subtitle: "Y" })).toBe(
      edited,
    );
  });
});

describe("editing the slides", () => {
  const base = normalizeDeck({
    slides: [{ title: "A" }, { title: "B" }, { title: "C" }],
  })!;
  it("edits, adds, removes and reorders slides", () => {
    expect(
      editSlide(base, 1, { title: "B2", bullets: ["x", "", "y"] }).slides[1],
    ).toMatchObject({ title: "B2", bullets: ["x", "", "y"] });
    expect(
      visibleBullets(
        editSlide(base, 1, { bullets: ["x", " ", "y"] }).slides[1],
      ),
    ).toEqual(["x", "y"]);
    expect(addSlide(base, 0).slides.map((s) => s.title)).toEqual([
      "A",
      "",
      "B",
      "C",
    ]);
    expect(removeSlide(base, 1).slides.map((s) => s.title)).toEqual(["A", "C"]);
    expect(
      removeSlide(normalizeDeck({ slides: [{ title: "only" }] })!, 0).slides,
    ).toHaveLength(1);
    expect(moveSlide(base, 2, -1).slides.map((s) => s.title)).toEqual([
      "A",
      "C",
      "B",
    ]);
    expect(moveSlide(base, 0, -1)).toBe(base);
    expect(stepSlide(2, 1, 3)).toBe(2);
    expect(stepSlide(0, -1, 3)).toBe(0);
  });
  it("rejects or repairs broken saved decks", () => {
    expect(normalizeDeck(null)).toBeNull();
    expect(normalizeDeck({ slides: "x" })).toBeNull();
    const d = normalizeDeck({
      level: "Z9",
      slides: [{ title: 5, bullets: ["ok", 3], graph: { kind: "question" } }],
    })!;
    expect(d.level).toBe("B1");
    expect(d.slides[0]).toMatchObject({
      title: "",
      bullets: ["ok"],
      graph: null,
    });
  });
});

describe("narration level (one optional AI request)", () => {
  const slide = {
    title: "Trust by year",
    bullets: ["1st year (n = 8): rated 4 or 5 4 of 8 (50.0%)"],
    narration:
      "In our survey, 4 of 8 first-year students (50.0%) rated their trust 4 or 5. This may mean they feel confident with AI.",
  };
  const req: LevelRequest = {
    level: "A2",
    slides: [slide, { title: "Conclusion", bullets: [], narration: "" }],
  };

  it("accepts a rewrite that keeps every number and adds no cause", () => {
    expect(
      narrationProblem(
        slide,
        "In our survey, 4 of 8 first-year students (50.0%) gave 4 or 5 for trust. Maybe they feel good about AI.",
      ),
    ).toBeNull();
  });
  it("keeps the old narration when numbers are changed, added or lost, or a cause is added", () => {
    expect(
      narrationProblem(slide, "Half of 9 students (50%) rated 4 or 5."),
    ).toMatch(/not on this slide/);
    expect(
      narrationProblem(slide, "Many first-year students trust AI."),
    ).toMatch(/left out numbers/);
    expect(
      narrationProblem(
        slide,
        "4 of 8 students (50.0%) rated 4 or 5. Using AI causes more trust.",
      ),
    ).toMatch(/causes/);
    const r = validateLevel(
      { narrations: ["Half of 9 students trust AI.", ""] },
      req,
      "ai",
    );
    expect(r.narrations).toEqual([slide.narration, ""]);
    expect(r.kept).toEqual([
      { index: 0, reason: expect.stringMatching(/not on this slide/) },
    ]);
  });
  it("keeps everything when the AI returns the wrong number of narrations", () => {
    const r = validateLevel({ narrations: ["x"] }, req, "ai");
    expect(r.narrations).toEqual([slide.narration, ""]);
  });
  it("practice mode never calls the AI and leaves the narration unchanged", async () => {
    const r = await runLevel(req, mockCtx);
    expect(r).toMatchObject({
      source: "mock",
      narrations: [slide.narration, ""],
      kept: [],
    });
  });
  it("sends one request and checks the answer (fake client, no network)", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              narrations: [
                "In our survey, 4 of 8 first-year students (50.0%) gave 4 or 5. Maybe they like AI.",
                "",
              ],
            }),
          },
        },
      ],
    });
    const client = {
      chat: { completions: { create } },
    } as unknown as ChatClient;
    const r = await runLevel(req, {
      mode: "ai",
      env: {},
      model: "gpt-5",
      maxOutputTokens: 1000,
      createClient: () => client,
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(r.narrations[0]).toMatch(/^In our survey, 4 of 8/);
    expect(r.kept).toEqual([]);
  });
  it("validates requests", () => {
    expect(isLevelRequest(req)).toBe(true);
    expect(isLevelRequest({ ...req, level: "X" })).toBe(false);
    expect(isLevelRequest({ level: "B1", slides: [] })).toBe(false);
  });
});

describe("narration level keeps the meaning clear (no live AI)", () => {
  const original = {
    title: "Contact and impressions",
    bullets: ["Currently: rated 4 or 5, 6 of 23 (26.1%)", "No contact: rated 4 or 5, 1 of 30 (3.3%)"],
    narration:
      "Among respondents who currently have personal contact, 26.1% expressed a positive impression, compared with only 3.3% of those without contact. This suggests that personal contact may be associated with more favourable attitudes, although students who already feel positive might also seek more contact.",
  };

  it("the prompt tells the AI to simplify the English, not the findings", async () => {
    const { LEVEL_SYSTEM_PROMPT } = await import("../../lib/studio/level");
    expect(LEVEL_SYSTEM_PROMPT).toContain("Simplify the language, never the research findings.");
    expect(LEVEL_SYSTEM_PROMPT).toContain("Name the subject of every sentence");
    expect(LEVEL_SYSTEM_PROMPT).toContain('Bad: "This may be related to more positive attitudes."');
    expect(LEVEL_SYSTEM_PROMPT).toContain("Keep the degree of certainty.");
    expect(LEVEL_SYSTEM_PROMPT).toContain("which direction (more or less, higher or lower)");
    expect(LEVEL_SYSTEM_PROMPT).toContain("Keep each number in the same sentence as what it describes");
  });

  it("keeps the old narration when the rewrite loses its subject (the real A2 example)", () => {
    const realA2 =
      "For students with current contact, 26.1% felt positive. For students without contact, only 3.3% felt positive. This may be related to more positive attitudes. But positive students might also seek more contact.";
    expect(narrationProblem(original, realA2)).toMatch(/unclear words/);
  });

  it("accepts a short rewrite that names who or what it means", () => {
    const clear =
      "In our survey, 26.1% of students with current contact felt positive. Only 3.3% of students without contact felt positive. Personal contact may be related to more positive attitudes. But students who already feel positive might also look for more contact.";
    expect(narrationProblem(original, clear)).toBeNull();
    // "This suggests that <subject> …" introduces a full clause, so it is clear.
    expect(narrationProblem(original, "26.1% of students with contact felt positive, but only 3.3% without contact. This suggests that personal contact may matter.")).toBeNull();
  });

  it("does not object to pronoun starts the students already used themselves", () => {
    const own = { title: "Intro", bullets: [], narration: "It is about our survey. It was fun." };
    expect(narrationProblem(own, "It is about our survey. It was fun to do.")).toBeNull();
    expect(narrationProblem(own, "It is about our survey. It was fun. It is short.")).toMatch(/unclear words/);
  });
});
