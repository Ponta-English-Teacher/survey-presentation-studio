import { describe, expect, it } from "vitest";
import { annotate, parenthetical, type Reading } from "../../lib/studio/furigana";

const EXAMPLES: Reading[] = [
  ["調査", "ちょうさ"], ["調査結果", "ちょうさけっか"], ["学生", "がくせい"], ["持っている", "もっている"], ["明らか", "あきらか"],
  ["考えます", "かんがえます"], ["増えました", "ふえました"], ["取り組む", "とりくむ"], ["示しています", "しめしています"],
  ["考えられます", "かんがえられます"], ["分かりました", "わかりました"],
];

describe("furigana", () => {
  it.each(EXAMPLES)("accepts the whole word %s", (word, reading) => {
    const text = `これは${word}。`;
    expect(annotate(text, [[word, reading]]).segments).not.toBeNull();
    expect(parenthetical(text, [[word, reading]])).toBe(`これは${word}（${reading}）。`);
  });

  it.each<[string, Reading[]]>([
    ["持っている", [["持", "も"]]],
    ["明らかです", [["明", "あき"]]],
    ["考えます", [["考", "かんが"]]],
    ["取り組む", [["取", "と"], ["組", "く"]]],
  ])("refuses character-only readings for %s", (text, readings) => {
    expect(annotate(text, readings).segments).toBeNull();
  });

  it("completes a verb whose reading stopped before its ending", () => {
    expect(parenthetical("考えられます", [["考え", "かんがえ"]])).toBe("考えられます（かんがえられます）");
    expect(parenthetical("分かりました。", [["分かり", "わかり"]])).toBe("分かりました（わかりました）。");
  });

  it("does not take particles into a word", () => {
    expect(parenthetical("学生は調査をしました。", [["学生", "がくせい"], ["調査", "ちょうさ"]])).toBe("学生（がくせい）は調査（ちょうさ）をしました。");
    expect(annotate("私の考えは", [["私", "わたし"], ["考え", "かんがえ"]]).segments!.map((s) => s.t)).toEqual(["私", "の", "考え", "は"]);
  });

  it("gives the same word different readings by position", () => {
    expect(parenthetical("今日は、今日の社会について。", [["今日", "きょう"], ["今日", "こんにち"], ["社会", "しゃかい"]])).toBe("今日（きょう）は、今日（こんにち）の社会（しゃかい）について。");
  });

  it("never changes the text: removing readings gives it back exactly", () => {
    const text = "調査結果を\n「示しています」 <b>& 学生たち。";
    const { segments } = annotate(text, [["調査結果", "ちょうさけっか"], ["示し", "しめし"], ["学生", "がくせい"]]);
    expect(segments!.map((s) => s.t).join("")).toBe(text);
  });

  it("refuses incomplete, misplaced or non-hiragana readings", () => {
    expect(annotate("調査の学生", [["調査", "ちょうさ"]]).segments).toBeNull();
    expect(annotate("調査", [["学生", "がくせい"]]).segments).toBeNull();
    expect(annotate("調査", [["調査", "chousa"]]).segments).toBeNull();
    expect(annotate("持っている", [["持っている", "もって"]]).segments).toBeNull();
  });
});
