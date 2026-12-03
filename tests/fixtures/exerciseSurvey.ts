/**
 * The example from the Phase 3 brief: 70% of male respondents and 50% of
 * female respondents exercise regularly (10 + 10 respondents).
 */
export const E = {
  ts: "Timestamp",
  gender: "What is your gender?",
  exercise: "Do you exercise regularly?",
  sport: "Which sports do you play? (select all that apply)",
  hours: "Hours of exercise per week",
  health: "I feel healthy",
  why: "Why do you (or don't you) exercise?",
};

const male = [
  ["Yes", "Soccer, Running", "5", "Agree", "It is fun"],
  ["Yes", "Soccer", "4", "Strongly agree", ""],
  ["Yes", "Running", "3", "Agree", "My friends play soccer"],
  ["Yes", "Basketball", "6", "Agree", ""],
  ["Yes", "Soccer, Basketball", "8", "Strongly agree", "I want to stay fit"],
  ["Yes", "Running", "2", "Neutral", ""],
  ["Yes", "Soccer", "4", "Agree", ""],
  ["No", "", "0", "Neutral", "No time because of my part-time job"],
  ["No", "", "1", "Disagree", ""],
  ["No", "Running", "1", "Agree", ""],
];
const female = [
  ["Yes", "Tennis", "3", "Agree", "I like tennis"],
  ["Yes", "Running", "2", "Agree", ""],
  ["Yes", "Tennis, Running", "4", "Strongly agree", ""],
  ["Yes", "Dance", "5", "Agree", "Dance club is fun"],
  ["Yes", "Tennis", "2", "Neutral", ""],
  ["No", "", "0", "Neutral", "Too busy with homework"],
  ["No", "", "1", "Agree", ""],
  ["No", "Dance", "1", "Disagree", ""],
  ["No", "", "0", "Neutral", ""],
  ["No", "", "0", "Agree", ""],
];

export const rows: Record<string, string>[] = [
  ...male.map((r) => ["Male", ...r]),
  ...female.map((r) => ["Female", ...r]),
].map((r, i) => ({
  [E.ts]: `2026/11/20 9:${String(10 + i).padStart(2, "0")}:00 AM GMT+9`,
  [E.gender]: r[0],
  [E.exercise]: r[1],
  [E.sport]: r[2],
  [E.hours]: r[3],
  [E.health]: r[4],
  [E.why]: r[5],
}));

export function toCsv(): string {
  const headers = Object.values(E);
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [headers.map(esc).join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}
