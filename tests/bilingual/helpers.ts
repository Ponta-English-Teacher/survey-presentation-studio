import { readFileSync } from "node:fs";
import { analyzeSurveyCsv } from "../../lib/engine";
import { answerGroups } from "../../lib/advice/comparisons";
import { normalizeDeck, type Deck } from "../../lib/studio/deck";
import { applyTranslation, pendingWork } from "../../lib/studio/pending";
import { runTranslate, type TranslateRequest } from "../../lib/studio/translate";
import type { ChatClient } from "../../lib/presentation-coach/service";

export const { dataset } = analyzeSurveyCsv(readFileSync("tests/fixtures/ai-english-survey.csv", "utf8"));
export const GROUP = "Would you recommend AI for English learning?";
export const TRUST = "How much do you trust AI-generated English? (1–5)";
export const graph = { kind: "comparison" as const, groupHeader: GROUP, targetHeader: TRUST, groups: answerGroups(dataset, GROUP)! };

export const makeDeck = (): Deck =>
  normalizeDeck({
    level: null,
    slides: [
      { id: "a", layout: "title", title: "AI and English learning", subtitle: "How do students use AI?", presenter: "Group 3", date: "9 December 2026", narration: "Hello. We are Group 3." },
      { id: "b", title: "Trust and recommendation", bullets: ["Yes (n = 20): rated 4 or 5 12 of 20 (60.0%)", "No (n = 10): rated 4 or 5 2 of 10 (20.0%)"], graph, narration: "In the Yes group, 60.0% trusted AI. In the No group, 20.0% did. This may be related." },
      { id: "c", title: "How useful is AI?", bullets: [], graph: { kind: "question", header: "How useful is AI for English learning? (1–5)" }, narration: "" },
    ],
  })!;

const kana = (i: number) => String.fromCharCode(0x30a2 + i);
const marks = (s: string) => (s.match(/⟦\d+⟧/g) ?? []).join("と");
const said = (en: string) => `調査の結果${marks(en)}です${/\b(may|might)\b/.test(en) ? "が、関係があるかもしれません" : ""}。`;
const READ = [{ w: "調査", r: "ちょうさ" }, { w: "結果", r: "けっか" }, { w: "関係", r: "かんけい" }];

/** A well-behaved fake AI: it answers from the prompt it is given. No network. */
export function fakeAI(change: (answer: any) => void = () => {}): { client: () => ChatClient; calls: any[] } {
  const calls: any[] = [];
  const client = (): ChatClient => ({
    chat: {
      completions: {
        create: async (args: any) => {
          calls.push(args);
          const prompt = JSON.parse(args.messages[1].content.split("\n\n").at(-1));
          const wanted = args.messages[1].content.includes("FURIGANA REQUESTED: yes");
          const readings = (ja: string) => (wanted ? READ.filter((x) => ja.includes(x.w)) : []);
          const answer = {
            texts: prompt.texts.map((t: any) => ({ i: t.i, ja: said(t.en) })),
            labels: prompt.labels.map((l: any) => ({ i: l.i, ja: `項目${kana(l.i)}${(l.en.match(/\d+/g) ?? []).join("〜")}`, readings: wanted ? [{ w: "項目", r: "こうもく" }] : [] })),
            groupReadings: prompt.groupReadings.map((g: any) => ({ i: g.i, readings: wanted ? [{ w: "項目", r: "こうもく" }] : [] })),
            narrations: prompt.narrations.map((n: any) => ({
              i: n.i,
              sentences: n.sentences.map((s: any) => {
                const ja = said(s.en);
                return { ja, readings: readings(ja) };
              }),
            })),
            annotations: prompt.annotations.map((a: any) => ({ i: a.i, readings: readings(a.ja) })),
          };
          change(answer);
          return { choices: [{ message: { content: JSON.stringify(answer) }, finish_reason: "stop" }] } as any;
        },
      },
    },
  });
  return { client, calls };
}

export const ctx = (createClient: () => ChatClient) => ({ mode: "ai" as const, env: {}, model: "gpt-5", maxOutputTokens: 24000, createClient });

export async function translate(deck: Deck, ai = fakeAI()) {
  const request: TranslateRequest = pendingWork(dataset, deck);
  const result = await runTranslate(request, ctx(ai.client));
  return { ...applyTranslation(dataset, deck, result), request, result, ai };
}
