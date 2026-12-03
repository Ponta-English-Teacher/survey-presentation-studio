import { describe, expect, it } from "vitest";
import { addTexts, checkClaims, emptyIndex } from "../../lib/presentation-coach/claims";
import { checkStatement, classifyStatement, isDiscouraged, numbersIn } from "../../lib/presentation-coach/guard";
import { findingEvidence } from "../../lib/presentation-coach/advice";
import { E } from "../fixtures/exerciseSurvey";
import { H } from "../fixtures/classSurvey";
import { classSetup, exerciseSetup } from "./helpers";

const cmp = exerciseSetup([{ kind: "comparison", group: E.gender, target: E.exercise }]).request;
const cmpEvidence = findingEvidence(cmp.findings[0], cmp);
const ind = classSetup([{ kind: "individual", question: H.gender }]).request;
const indEvidence = findingEvidence(ind.findings[0], ind);

describe("numerical claims", () => {
  it("reads numbers, including thousands separators", () => {
    expect(numbersIn("¥10,000 and 57.1% of 14")).toEqual([10000, 57.1, 14]);
  });

  it("accepts true claims, with the usual rounding", () => {
    expect(checkClaims("8 of 14 respondents (57.1%) chose \"Female\".", indEvidence)).toBeNull();
    expect(checkClaims("About 57% of our respondents were female.", indEvidence)).toBeNull();
    expect(checkClaims("70% of male respondents answered \"Yes\", compared with 50% of female respondents.", cmpEvidence)).toBeNull();
    expect(checkClaims("The gap was 20 percentage points.", cmpEvidence)).toBeNull();
  });

  it("rejects invented numbers — including small whole numbers", () => {
    expect(checkClaims("63% of respondents were female.", indEvidence)).toBe("number");
    expect(checkClaims("We surveyed 120 students.", indEvidence)).toBe("number");
    expect(checkClaims("3 respondents chose \"Male\".", indEvidence)).toBe("number");
    expect(checkClaims("The top 3 answers were similar.", indEvidence)).toBe("number");
  });

  it("checks denominators", () => {
    // 8 is a real count, but it was out of 14, not 15.
    expect(checkClaims("8 of 15 respondents chose \"Female\".", indEvidence)).toBe("denominator");
    expect(checkClaims("8 out of 14 respondents chose \"Female\".", indEvidence)).toBeNull();
  });

  it("checks that a percentage belongs to the answer or group it is attached to", () => {
    // 57.1% is Female's share; it is not Male's.
    expect(checkClaims("57.1% chose \"Male\".", indEvidence)).toBe("category");
    // Swapped groups: 50% was the female share, not the male share.
    expect(checkClaims("50% of male respondents answered \"Yes\", compared with 70% of female respondents.", cmpEvidence)).toBe("category");
    expect(checkClaims("7 of 10 female respondents answered \"Yes\".", cmpEvidence)).toBe("category");
  });

  it("keeps units apart: percentages are not counts, and percentage points are not percentages", () => {
    // 14 is a count (respondents), never a percentage.
    expect(checkClaims("14% of respondents were female.", indEvidence)).toBe("number");
    expect(checkClaims("A gap of 70 percentage points.", cmpEvidence)).toBe("number");
    expect(checkClaims("A gap of 25 percentage points.", cmpEvidence)).toBe("number");
  });

  it("ignores numbers inside question wording and labels like '1st'", () => {
    const idx = addTexts(emptyIndex(), []);
    idx.masks.push("How satisfied are you with this class? (1-5)");
    expect(checkClaims('Answers to "How satisfied are you with this class? (1-5)" were positive.', idx)).toBeNull();
    expect(checkClaims("Most 1st year respondents agreed.", idx)).toBeNull();
  });
});

describe("tone", () => {
  it.each([
    "However, because of the small sample size and lack of statistical significance, we cannot draw meaningful conclusions.",
    "The difference is not statistically significant.",
    "The p-value is above 0.05.",
    "Our sample is too small to say anything.",
    "We cannot draw conclusions from this.",
    "These results cannot be generalized.",
    "One limitation of our survey is the number of respondents.",
    "This proves that exercise makes students healthy.",
    "Having a job causes higher spending.",
    "Part-time work leads to more spending.",
  ])("rejects: %s", (text) => {
    expect(isDiscouraged(text)).toBe(true);
  });

  it.each([
    "According to our survey results, 70% of male respondents exercise regularly, compared with 50% of female respondents.",
    "Regular exercise was more common among the male respondents in our survey.",
    "One possible explanation is that many male respondents play team sports.",
    'One respondent wrote: "Stress causes me to eat more"',
    'The most common answer to "What causes your stress?" was "Exams".',
  ])("accepts: %s", (text) => {
    expect(isDiscouraged(text)).toBe(false);
  });

  it("explains why a sentence was rejected", () => {
    expect(checkStatement("70% of male respondents answered \"Yes\".", cmpEvidence)).toEqual({ ok: true });
    expect(checkStatement("71% of male respondents answered \"Yes\".", cmpEvidence)).toEqual({ ok: false, reason: "number" });
    expect(checkStatement("This is not statistically significant.", cmpEvidence)).toEqual({ ok: false, reason: "tone" });
    expect(checkStatement("   ", cmpEvidence)).toEqual({ ok: false, reason: "empty" });
  });
});

describe("facts and interpretations", () => {
  it("relabels a speculative 'observation' as an interpretation", () => {
    expect(classifyStatement("observation", "70% of male respondents answered \"Yes\".")).toBe("observation");
    expect(classifyStatement("observation", "This may be because men play more team sports.")).toBe("interpretation");
    expect(classifyStatement("observation", "These results suggest that exercise is common.")).toBe("interpretation");
    expect(classifyStatement("observation", "Respondents could choose more than one option.")).toBe("observation");
    expect(classifyStatement("interpretation", "Anything")).toBe("interpretation");
  });
});
