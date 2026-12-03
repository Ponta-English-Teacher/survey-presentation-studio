import { describe, expect, it } from "vitest";
import { detectQuestionAuto, resolveQuestion, inferTextOrdinal } from "../../lib/engine";

const col = (...v: string[]) => v;

describe("metadata detection", () => {
  it("detects Google Forms timestamps by value and by header", () => {
    const r = detectQuestionAuto("Timestamp", col("2026/07/02 10:15:30 AM GMT+9", "2026/07/02 10:20:11 AM GMT+9"));
    expect(r.type).toBe("metadata");
    expect(detectQuestionAuto("Submitted at", col("whatever")).type).toBe("metadata");
    expect(detectQuestionAuto("When", col("2026-07-02 10:15", "2026-07-02 11:00")).type).toBe("metadata");
  });
  it("detects e-mail addresses", () => {
    expect(detectQuestionAuto("Contact", col("a@x.jp", "b@y.com")).type).toBe("metadata");
  });
});

describe("numeric vs rating-scale detection", () => {
  it("detects ages as numeric", () => {
    const r = detectQuestionAuto("Age", col("19", "20", "20", "21", "35"));
    expect(r.type).toBe("numeric");
  });
  it("detects decimals and large integers as numeric with high confidence", () => {
    expect(detectQuestionAuto("Hours slept", col("6.5", "7", "8")).detection.confidence).toBe("high");
    const money = detectQuestionAuto("Monthly spending", col("12000", "30000", "45000"));
    expect(money.type).toBe("numeric");
    expect(money.detection.confidence).toBe("high");
  });
  it("detects 1–5 answers with a scale-like header as ordinal and keeps all 5 levels", () => {
    const r = detectQuestionAuto("How satisfied are you with the class? (1-5)", col("3", "4", "4", "5", "2"));
    expect(r.type).toBe("ordinal");
    expect(r.numericCoded).toBe(true);
    expect(r.ordinalOrder).toEqual(["1", "2", "3", "4", "5"]);
    expect(r.detection.confidence).toBe("high");
  });
  it("treats unlabelled 1–5 answers as ordinal but asks for review", () => {
    const r = detectQuestionAuto("I enjoy speaking English", col("1", "2", "3", "3", "5"));
    expect(r.type).toBe("ordinal");
    expect(r.detection.needsReview).toBe(true);
    expect(r.detection.alternatives).toContain("numeric");
  });
  it("does not mistake hours of sleep (5–7) for a rating scale", () => {
    expect(detectQuestionAuto("Hours of sleep", col("5", "6", "7", "6", "7")).type).toBe("numeric");
  });
  it("reads thousands-separated numbers as numeric", () => {
    expect(detectQuestionAuto("Savings", col("1,200", "3,500", "10,000")).type).toBe("numeric");
  });
});

describe("ordinal text detection and ordering", () => {
  it("orders Likert answers by meaning, not alphabetically", () => {
    const r = detectQuestionAuto(
      "English is useful",
      col("Agree", "Strongly agree", "Neutral", "Disagree", "Agree")
    );
    expect(r.type).toBe("ordinal");
    const order = r.ordinalOrder!;
    // Strongly disagree is unobserved but belongs to the 5-point scale, in position 0.
    expect(order).toEqual(["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]);
    expect(order).not.toEqual([...order].sort());
  });
  it("orders frequency answers", () => {
    const r = detectQuestionAuto("How often do you cook?", col("Often", "Never", "Sometimes", "Sometimes", "Always"));
    expect(r.type).toBe("ordinal");
    expect(r.ordinalOrder).toEqual(["Never", "Rarely", "Sometimes", "Often", "Always"]);
    // Other templates also fit, but they agree on the order of the answers given, so no confirmation is needed.
    expect(r.detection.needsReview).toBe(false);
  });
  it("orders money brackets numerically ('¥10,000–¥20,000' after '¥5,000–¥10,000')", () => {
    const r = detectQuestionAuto(
      "Monthly spending on food",
      col(
        "More than ¥20,000",
        "¥10,000–¥20,000",
        "Less than ¥5,000",
        "¥5,000–¥10,000",
        "¥5,000–¥10,000",
        "Less than ¥5,000"
      )
    );
    expect(r.type).toBe("ordinal");
    expect(r.orderSource).toBe("numeric_ranges");
    expect(r.ordinalOrder).toEqual([
      "Less than ¥5,000",
      "¥5,000–¥10,000",
      "¥10,000–¥20,000",
      "More than ¥20,000",
    ]);
  });
  it("orders hour ranges and open-ended bounds", () => {
    const o = inferTextOrdinal(["3 hours or more", "1-2 hours", "Less than 1 hour", "2-3 hours"]);
    expect(o?.order).toEqual(["Less than 1 hour", "1-2 hours", "2-3 hours", "3 hours or more"]);
  });
  it("does not treat yes/no or arbitrary categories as ordinal", () => {
    expect(detectQuestionAuto("Part-time job?", col("Yes", "No", "Yes", "No", "Yes")).type).toBe("single_choice");
    expect(inferTextOrdinal(["Train", "Bus", "Bicycle"])).toBeNull();
  });
  it("does not ask for confirmation when every fitting template gives the same order", () => {
    const r = detectQuestionAuto("Cooking", col("Never", "Often"));
    expect(r.type).toBe("ordinal");
    expect(r.detection.needsReview).toBe(false);
  });
  it("detects frequency answers such as 'Several times a week' and 'Daily' as an ordered scale", () => {
    const r = detectQuestionAuto("How often?", col("Daily", "Rarely", "Once a week", "Several times a week", "Never", "Daily"));
    expect(r.type).toBe("ordinal");
    expect(r.ordinalOrder).toEqual(["Never", "Rarely", "Once a week", "Several times a week", "Daily"]);
  });
  it("keeps a 1–5 rating scale with all five levels when the question states the range", () => {
    const r = detectQuestionAuto("How useful is it? (1–5)", col("3", "4", "4", "3", "2"));
    expect(r.type).toBe("ordinal");
    expect(r.ordinalOrder).toEqual(["1", "2", "3", "4", "5"]);
  });
});

describe("written answers with commas", () => {
  it("are written answers, not multiple selections", () => {
    const r = detectQuestionAuto(
      "What is one benefit or concern?",
      col(
        "It is useful, but I worry about mistakes.",
        "It helps me, and it is fast.",
        "I sometimes copy answers without understanding them.",
        "I sometimes copy answers without understanding them.",
        "It is fast, but not always correct.",
        "It helps me, and it is fast."
      )
    );
    expect(r.type).toBe("open_ended");
  });
});

describe("multiple-selection detection", () => {
  it("detects checkbox answers where options recur in combinations", () => {
    const r = detectQuestionAuto(
      "Which foods do you eat? (select all that apply)",
      col("Pizza, Sushi", "Sushi", "Pizza, Ramen, Sushi", "Ramen", "Pizza", "Sushi, Ramen")
    );
    expect(r.type).toBe("multiple_choice");
    expect(r.delimiter).toBe(",");
    expect(r.detection.confidence).toBe("high");
  });
  it("detects semicolon-separated and Japanese-comma answers", () => {
    expect(
      detectQuestionAuto("Hobbies", col("Music; Sports", "Music", "Sports; Reading", "Reading", "Music; Reading")).delimiter
    ).toBe(";");
    expect(
      detectQuestionAuto("趣味", col("音楽、映画", "映画", "音楽、読書", "読書", "映画、読書")).delimiter
    ).toBe("、");
  });
  it("does NOT treat single-choice options that contain commas as multiple selection", () => {
    const r = detectQuestionAuto(
      "Do you like English?",
      col("Yes, I do", "No, I don't", "Yes, I do", "Yes, I do", "No, I don't")
    );
    expect(r.type).toBe("single_choice");
  });
  it("does NOT treat 'City, Country' answers as multiple selection", () => {
    const r = detectQuestionAuto(
      "Hometown",
      col("Tokyo, Japan", "Osaka, Japan", "Tokyo, Japan", "Kyoto, Japan", "Osaka, Japan")
    );
    expect(r.type).not.toBe("multiple_choice");
  });
  it("does NOT treat comma-containing money brackets as multiple selection", () => {
    const r = detectQuestionAuto(
      "Rent",
      col("¥5,000–¥10,000", "Less than ¥5,000", "¥5,000–¥10,000", "More than ¥20,000", "Less than ¥5,000")
    );
    expect(r.type).toBe("ordinal");
  });
  it("does NOT treat sentences with commas as multiple selection", () => {
    const r = detectQuestionAuto(
      "Why do you study English?",
      col(
        "I want to travel abroad, and I think English helps a lot",
        "For my future job, because many companies need it",
        "Because I like movies, especially American ones in English",
        "To talk with friends from other countries, if I get the chance"
      )
    );
    expect(r.type).toBe("open_ended");
  });
  it("uses the header when everyone happened to pick one option", () => {
    const r = detectQuestionAuto("Which clubs do you belong to? (select all that apply)", col("Tennis", "Music", "Tennis"));
    expect(r.type).toBe("multiple_choice");
    expect(r.detection.needsReview).toBe(true);
  });
});

describe("single-choice and open-ended detection", () => {
  it("detects ordinary categorical questions", () => {
    const r = detectQuestionAuto("Gender", col("Female", "Male", "Female", "Female", "Male", "Other"));
    expect(r.type).toBe("single_choice");
  });
  it("detects free text", () => {
    const r = detectQuestionAuto(
      "Any comments?",
      col("I enjoyed the class very much", "Too much homework for me", "Please use more pair work", "Nothing in particular")
    );
    expect(r.type).toBe("open_ended");
  });
  it("keeps a many-option choice question reviewable instead of excluding it", () => {
    const answers = ["A", "B", "C", "D", "E", "F", "G", "H"].map((x) => `Club ${x}`);
    const r = detectQuestionAuto("Club", answers);
    expect(["single_choice", "open_ended"]).toContain(r.type);
    expect(r.detection.needsReview).toBe(true);
    expect(r.detection.alternatives.length).toBeGreaterThan(0);
  });
  it("handles an unanswered column without throwing", () => {
    const r = detectQuestionAuto("Skipped", col("", "", ""));
    expect(r.detection.needsReview).toBe(true);
  });
});

describe("manual correction", () => {
  const raw = col("Pizza, Sushi", "Sushi", "Pizza");

  it("forces a type and marks detection as manual", () => {
    const r = resolveQuestion("Food", raw, { type: "single_choice" });
    expect(r.type).toBe("single_choice");
    expect(r.detection.confidence).toBe("manual");
    expect(r.detection.needsReview).toBe(false);
  });
  it("accepts a declared delimiter and options for multiple selection", () => {
    const r = resolveQuestion("Food", ["Fast food, snacks, Fruit"], {
      type: "multiple_choice",
      delimiter: ",",
      options: ["Fast food, snacks", "Fruit"],
    });
    expect(r.type).toBe("multiple_choice");
    expect(r.options).toEqual(["Fast food, snacks", "Fruit"]);
  });
  it("infers multiple_choice from options/delimiter and ordinal from ordinalOrder", () => {
    expect(resolveQuestion("Food", raw, { options: ["Pizza", "Sushi"] }).type).toBe("multiple_choice");
    const r = resolveQuestion("Grade", col("2nd year", "1st year", "3rd year"), {
      ordinalOrder: ["1st year", "2nd year", "3rd year"],
    });
    expect(r.type).toBe("ordinal");
    expect(r.orderSource).toBe("manual");
  });
  it("turns numeric 1–5 into ordinal on request and text into ordinal with unknown order", () => {
    const num = resolveQuestion("Rating", col("1", "4", "5"), { type: "ordinal" });
    expect(num.numericCoded).toBe(true);
    const text = resolveQuestion("Grade", col("2nd year", "1st year"), { type: "ordinal" });
    expect(text.orderSource).toBe("unknown");
  });
  it("can force a numeric-looking column to single choice", () => {
    expect(resolveQuestion("Age", col("19", "20", "21"), { type: "single_choice" }).type).toBe("single_choice");
  });
});
