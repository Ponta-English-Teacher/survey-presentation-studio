/**
 * A small Google-Forms-style export (15 respondents) used for end-to-end checks.
 * Contains: timestamp, single choice, money brackets, Likert text, 1–5 rating,
 * checkbox question, age, free text, and a question with many distinct short answers.
 */
export const H = {
  ts: "Timestamp",
  gender: "What is your gender?",
  job: "Do you have a part-time job?",
  food: "Monthly spending on food",
  agree: "English is important for my future",
  rate: "How satisfied are you with this class? (1-5)",
  clubs: "Which clubs do you belong to? (select all that apply)",
  age: "Age",
  comment: "Any comments?",
  hometown: "Hometown",
};

export const rows: Record<string, string>[] = [
  ["F", "Yes", "¥10,000–¥20,000", "Strongly agree", "5", "Tennis, Music", "19", "I enjoyed the class very much", "Tokyo"],
  ["F", "Yes", "¥10,000–¥20,000", "Agree", "4", "Music", "20", "", "Osaka"],
  ["F", "No", "¥5,000–¥10,000", "Agree", "4", "Tennis", "19", "Please use more pair work", "Kyoto"],
  ["M", "Yes", "More than ¥20,000", "Neutral", "3", "Tennis, Soccer", "21", "Too much homework for me", "Nagoya"],
  ["M", "No", "Less than ¥5,000", "Agree", "4", "Soccer", "20", "", "Sapporo"],
  ["F", "No", "¥5,000–¥10,000", "Strongly agree", "5", "Music, Tennis", "20", "Nothing in particular, really", "Sendai"],
  ["M", "No", "¥5,000–¥10,000", "Disagree", "2", "", "22", "", "Fukuoka"],
  ["F", "Yes", "¥10,000–¥20,000", "Agree", "4", "Tennis", "19", "The teacher explains things clearly", "Kobe"],
  ["M", "Yes", "¥10,000–¥20,000", "Neutral", "3", "Soccer, Music", "21", "", "Nara"],
  ["F", "No", "Less than ¥5,000", "Agree", "5", "Music", "20", "", "Chiba"],
  ["M", "No", "¥5,000–¥10,000", "Agree", "4", "Soccer", "21", "I want more speaking practice", "Saitama"],
  ["F", "Yes", "¥10,000–¥20,000", "Agree", "4", "Tennis, Music", "20", "", "Hiroshima"],
  ["M", "Yes", "More than ¥20,000", "Strongly agree", "5", "Soccer", "20", "", "Kumamoto"],
  ["F", "No", "¥5,000–¥10,000", "Neutral", "3", "Music", "19", "", "Okayama"],
  ["", "Yes", "¥10,000–¥20,000", "Agree", "4", "Tennis", "22", "", "Niigata"],
].map((r, i) => ({
  [H.ts]: `2026/07/02 10:${String(10 + i).padStart(2, "0")}:00 AM GMT+9`,
  [H.gender]: r[0] === "F" ? "Female" : r[0] === "M" ? "Male" : "",
  [H.job]: r[1],
  [H.food]: r[2],
  [H.agree]: r[3],
  [H.rate]: r[4],
  [H.clubs]: r[5],
  [H.age]: r[6],
  [H.comment]: r[7],
  [H.hometown]: r[8],
}));

export function toCsv(): string {
  const headers = Object.values(H);
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [headers.map(esc).join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}
