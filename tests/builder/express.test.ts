import { describe, expect, it, vi } from "vitest";
import {
  buildExpressPrompt,
  checkSuggestion,
  EXPRESS_SYSTEM_PROMPT,
  isExpressRequest,
  marksOpinion,
  mockExpress,
  runExpress,
  tidyEnglish,
} from "../../lib/presentation-builder/express";
import type { ChatClient } from "../../lib/presentation-coach/service";

const req = (text: string) => ({ text, slideTitle: "Do you exercise regularly?", facts: ["Yes: 12 (60.0% of 20).", "No: 8 (40.0% of 20)."] });

function fakeClient(content: string) {
  const create = vi.fn(async () => ({ choices: [{ message: { content } }] }));
  return { client: { chat: { completions: { create } } } as ChatClient, create };
}

describe("practice mode (mock)", () => {
  it("keeps the student's idea and marks it as their opinion", () => {
    const r = mockExpress(req("i was surprised many people exercise"));
    expect(r.suggestion).toBe("I was surprised many people exercise.");
    expect(r.opinionMarked).toBe(true);
    const r2 = mockExpress(req("maybe students with club activities exercise more"));
    expect(r2.suggestion).toBe("I think maybe students with club activities exercise more.");
  });

  it("does not pretend to translate Japanese", () => {
    const r = mockExpress(req("運動している人が思ったより多くて驚きました"));
    expect(r.suggestion).toBeNull();
    expect(r.note).toMatch(/cannot translate Japanese/);
  });

  it("tidies only spacing, capitals and punctuation", () => {
    expect(tidyEnglish("  i think  this is interesting ")).toBe("I think this is interesting.");
    expect(tidyEnglish("Why? ")).toBe("Why?");
  });
});

describe("checking AI suggestions", () => {
  it("refuses suggestions that add numbers the student did not write", () => {
    expect(checkSuggestion("I was surprised that 60% of us exercise.", req("I was surprised that so many of us exercise."))).toBeNull(); // 60% is on the slide
    expect(checkSuggestion("I was surprised that 75% of us exercise.", req("I was surprised that so many of us exercise."))).toBe("new_number");
    expect(checkSuggestion("About 3 hours a week seems normal to me.", req("I think it is normal."))).toBe("new_number");
  });

  it("refuses suggestions that are much longer than the comment (new ideas added)", () => {
    expect(checkSuggestion("x".repeat(300), req("short idea"))).toBe("too_long");
    expect(checkSuggestion("   ", req("idea"))).toBe("empty");
  });

  it("recognises opinion markers", () => {
    expect(marksOpinion("I think most students are busy.")).toBe(true);
    expect(marksOpinion("In my opinion, this is interesting.")).toBe(true);
    expect(marksOpinion("60% of respondents exercise.")).toBe(false);
  });
});

describe("AI mode (fake client, no network)", () => {
  it("never creates a client without a key", async () => {
    const createClient = vi.fn();
    const r = await runExpress(req("i like this result"), { env: {}, createClient });
    expect(createClient).not.toHaveBeenCalled();
    expect(r.source).toBe("mock");
  });

  it("returns the AI's English with its note", async () => {
    const { client, create } = fakeClient(
      JSON.stringify({ english: "I was surprised that so many of our classmates exercise regularly.", note: "I made the sentence more natural." })
    );
    const r = await runExpress(req("運動している人が多くて驚いた"), { env: { OPENAI_API_KEY: "sk-test" }, createClient: () => client });
    expect(r).toEqual({
      source: "ai",
      suggestion: "I was surprised that so many of our classmates exercise regularly.",
      note: "I made the sentence more natural.",
      opinionMarked: true,
    });
    const args = (create.mock.calls[0] as unknown as [Record<string, any>])[0];
    expect(args.messages[0].content).toBe(EXPRESS_SYSTEM_PROMPT);
    expect(args.messages[1].content).toContain("運動している人が多くて驚いた");
  });

  it("hides a suggestion that invents numbers", async () => {
    const { client } = fakeClient(JSON.stringify({ english: "I think 85% of students exercise.", note: "" }));
    const r = await runExpress(req("I think most students exercise."), { env: { OPENAI_API_KEY: "sk-test" }, createClient: () => client });
    expect(r.suggestion).toBeNull();
    expect(r.note).toMatch(/added a number/);
  });
});

describe("prompt and request", () => {
  it("tells the AI to keep the student's idea and never write a new comment", () => {
    expect(EXPRESS_SYSTEM_PROMPT).toMatch(/Keep the student's idea exactly/);
    expect(EXPRESS_SYSTEM_PROMPT).toMatch(/Never write a new comment for the student/);
    expect(EXPRESS_SYSTEM_PROMPT).toMatch(/own opinion/);
    expect(buildExpressPrompt(req("idea"))).toContain("Student's comment:\nidea");
  });

  it("validates requests", () => {
    expect(isExpressRequest(req("idea"))).toBe(true);
    expect(isExpressRequest(req("   "))).toBe(false);
    expect(isExpressRequest(req("x".repeat(1001)))).toBe(false);
    expect(isExpressRequest({ text: "idea" })).toBe(false);
  });
});

describe("practice note", () => {
  it("only mentions adding “I think” when it was added", () => {
    expect(mockExpress(req("I was surprised by this")).note).not.toMatch(/I think/);
    expect(mockExpress(req("this is interesting")).note).toMatch(/“I think” was added/);
  });
});
