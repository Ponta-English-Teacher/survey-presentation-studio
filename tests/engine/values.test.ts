import { describe, expect, it } from "vitest";
import { isMissing, normalizeKey, parseNumber, splitSelections } from "../../lib/engine";

describe("isMissing", () => {
  it("treats blanks and N/A markers as missing, but not real answers like 'None'", () => {
    expect(isMissing(undefined)).toBe(true);
    expect(isMissing("")).toBe(true);
    expect(isMissing("   ")).toBe(true);
    expect(isMissing("N/A")).toBe(true);
    expect(isMissing("na")).toBe(true);
    expect(isMissing("None")).toBe(false);
    expect(isMissing("0")).toBe(false);
    expect(isMissing("No")).toBe(false);
  });
});

describe("normalizeKey", () => {
  it("merges case, spacing and full-width variants", () => {
    expect(normalizeKey("  Yes ")).toBe(normalizeKey("yes"));
    expect(normalizeKey("ＹＥＳ")).toBe(normalizeKey("yes"));
    expect(normalizeKey("Very   often")).toBe("very often");
  });
});

describe("parseNumber", () => {
  it("reads plain, decimal, signed, thousands, currency, percent and full-width numbers", () => {
    expect(parseNumber("12")).toBe(12);
    expect(parseNumber("-3.5")).toBe(-3.5);
    expect(parseNumber("1,200")).toBe(1200);
    expect(parseNumber("¥1,200")).toBe(1200);
    expect(parseNumber("８０")).toBe(80);
    expect(parseNumber("45%")).toBe(45);
    expect(parseNumber("0")).toBe(0);
  });
  it("rejects non-numbers, lists and values with units", () => {
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("1,2")).toBeNull();
    expect(parseNumber("3 hours")).toBeNull();
    expect(parseNumber("")).toBeNull();
  });
});

describe("splitSelections (not a blind comma split)", () => {
  it("splits a plain list", () => {
    expect(splitSelections("Pizza, Sushi, Ramen", ",")).toEqual(["Pizza", "Sushi", "Ramen"]);
  });
  it("keeps a single option whole", () => {
    expect(splitSelections("Pizza", ",")).toEqual(["Pizza"]);
  });
  it("does not split thousands separators", () => {
    expect(splitSelections("¥5,000–¥10,000", ",")).toEqual(["¥5,000–¥10,000"]);
    expect(splitSelections("Rent (¥50,000), Food", ",")).toEqual(["Rent (¥50,000)", "Food"]);
  });
  it("does not split inside brackets", () => {
    expect(splitSelections("Sports (soccer, tennis), Music", ",")).toEqual([
      "Sports (soccer, tennis)",
      "Music",
    ]);
    expect(splitSelections("運動（サッカー、テニス）、音楽", "、")).toEqual([
      "運動(サッカー、テニス)",
      "音楽",
    ]);
  });
  it("recovers when a bracket is never closed", () => {
    expect(splitSelections("1) Food, 2) Music", ",")).toEqual(["1) Food", "2) Music"]);
    expect(splitSelections("Food (cheap, Music", ",")).toEqual(["Food (cheap", "Music"]);
  });
  it("keeps declared options that contain the delimiter", () => {
    const options = ["Fast food, snacks", "Fruit", "Rice"];
    expect(splitSelections("Fast food, snacks, Fruit", ",", options)).toEqual([
      "Fast food, snacks",
      "Fruit",
    ]);
    expect(splitSelections("Fast food, snacks", ",", options)).toEqual(["Fast food, snacks"]);
    // Without the declaration it IS two options — that is why the student can declare them.
    expect(splitSelections("Fast food, snacks", ",")).toEqual(["Fast food", "snacks"]);
  });
  it("supports semicolons, pipes and Japanese commas", () => {
    expect(splitSelections("A; B", ";")).toEqual(["A", "B"]);
    expect(splitSelections("A|B", "|")).toEqual(["A", "B"]);
    expect(splitSelections("映画、音楽、読書", "、")).toEqual(["映画", "音楽", "読書"]);
  });
  it("ignores empty pieces", () => {
    expect(splitSelections("A,, B,", ",")).toEqual(["A", "B"]);
  });
});
