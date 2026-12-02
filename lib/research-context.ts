// ── Types ─────────────────────────────────────────────────────────────────────

export type ResearchSetting =
  | "classroom_survey_practice"
  | "classroom_survey_outside"
  | "graduation_thesis"
  | "independent_research"
  | "other";

export type AITask =
  | "discover_findings"
  | "explain_relationships"
  | "build_presentation"
  | "rigorous_analysis"
  | "graduation_thesis_support";

export type AIEmphasis =
  | "interesting_stories"
  | "relationships"
  | "statistical_analysis"
  | "balanced";

export type Audience = "classmates" | "teacher" | "academic" | "general";

export type StudentLevel =
  | "beginner"
  | "intermediate"
  | "advanced"
  | "graduation_thesis";

export interface ResearchContext {
  researchSetting: ResearchSetting[];
  aiTasks: AITask[];
  aiEmphasis: AIEmphasis;
  audience: Audience;
  studentLevel: StudentLevel;
  /** What the survey is about, e.g. "Students' spending habits". */
  topic?: string;
  /** The question the presentation tries to answer. */
  researchQuestion?: string;
  /** Optional expected answer to the research question. */
  hypothesis: string;
}

// ── Defaults ──────────────────────────────────────────────────────────────────

export const DEFAULT_RESEARCH_CONTEXT: ResearchContext = {
  researchSetting: ["classroom_survey_practice"],
  aiTasks: ["discover_findings", "explain_relationships", "build_presentation"],
  aiEmphasis: "balanced",
  audience: "classmates",
  studentLevel: "beginner",
  topic: "",
  researchQuestion: "",
  hypothesis: "",
};

// ── AI guidance maps ──────────────────────────────────────────────────────────

const SETTING_NOTES: Record<ResearchSetting, string> = {
  classroom_survey_practice:
    "This is a classroom survey for presentation practice (typically 15–25 respondents from one class). Be encouraging and educational. Frame findings as observations and learning opportunities, not definitive conclusions. Do not pathologize the small sample size — it is expected and completely normal for this context.",
  classroom_survey_outside:
    "This survey also included participants outside the classroom. The sample may be slightly more diverse, but is still small. Be cautious about generalization; note when sub-groups become very small.",
  graduation_thesis:
    "This is graduation thesis research. Apply academic framing throughout. Note methodological limitations clearly. Use formal academic language. Suggest areas for further research where appropriate.",
  independent_research:
    "This is an independent student research project. Apply standard research caution — acknowledge limitations of small samples and self-reported data.",
  other:
    "Treat this as a student research project. Apply appropriate academic caution for the sample size.",
};

const TASK_NOTES: Record<AITask, string> = {
  discover_findings:
    "Discover interesting findings: surface surprising or noteworthy patterns. Prioritize novelty and audience interest. If something is statistically weak but genuinely surprising, flag it as interesting even if inconclusive.",
  explain_relationships:
    "Explain relationships between variables: make cross-tabulation and comparative findings central to your analysis. Always ask what one variable predicts or suggests about another. Overall distribution patterns are background context.",
  build_presentation:
    "Build a presentation: frame every finding in terms of how it would work as a slide. Consider narrative flow, audience engagement, and the overall story arc. Ask: what is the clearest, most compelling story the data tells?",
  rigorous_analysis:
    "Rigorous statistical analysis: emphasize statistical accuracy, explicitly note limitations, and avoid overstatement. Use methodologically cautious language throughout. Distinguish correlational from causal claims.",
  graduation_thesis_support:
    "Graduation thesis support: apply full academic research standards. Discuss methodology, statistical assumptions, and study limitations. Every interpretive claim must be carefully hedged. Connect findings to broader research context where relevant.",
};

const EMPHASIS_NOTES: Record<AIEmphasis, string> = {
  interesting_stories:
    "Emphasis: narrative coherence and engaging stories. Choose the most compelling finding over the most statistically solid one. Prioritize what would make an audience lean forward and remember the presentation.",
  relationships:
    "Emphasis: cross-tabulation and relationships between variables. Comparative analysis is the center; overall distribution patterns are background context only. Always ask 'what does X tell us about Y?'",
  statistical_analysis:
    "Emphasis: statistical accuracy and proportional thinking. Lead with numbers. Contextualize all percentages against the total sample size. Do not make claims that outrun the data.",
  balanced:
    "Emphasis: balance narrative interest, relationship analysis, and statistical accuracy equally. Let the data determine what is most important for each specific finding.",
};

const AUDIENCE_NOTES: Record<Audience, string> = {
  classmates:
    "Audience: same-age peers (classmates). Use casual, friendly language they will immediately understand. Avoid jargon entirely. Relatable comparisons and everyday examples beat technical explanations every time.",
  teacher:
    "Audience: the course teacher. Slightly more formal than peer language, but still accessible. You can use simple research terminology where it genuinely helps clarity.",
  academic:
    "Audience: an academic audience. Use formal academic language. Cite limitations. Avoid overstatement. Write as you would for a conference presentation or academic paper review.",
  general:
    "Audience: a general (non-specialist) audience. Use plain language. Assume no prior knowledge of research methods, statistics, or the survey topic. Define any term that is not everyday vocabulary.",
};

const LEVEL_NOTES: Record<StudentLevel, string> = {
  beginner:
    "Student level: beginner. This student is new to research and data analysis. Explain all statistical concepts in simple terms. Avoid technical jargon without definition. Be encouraging. Focus on the clearest and most obvious findings first before introducing nuance.",
  intermediate:
    "Student level: intermediate. This student has some research experience. You can use basic research terminology without extensive explanation. Help them go beyond surface-level description toward interpretation.",
  advanced:
    "Student level: advanced. This student is comfortable with research methods. You can discuss nuance, methodological assumptions, and analytical trade-offs without extensive hand-holding.",
  graduation_thesis:
    "Student level: graduation thesis level. Apply full research rigor. Discuss effect sizes, sample representativeness, research design implications, and connections to broader literature where relevant.",
};

// ── Task combination guidance ─────────────────────────────────────────────────

function getCombinedTaskGuidance(tasks: AITask[]): string | null {
  const has = (t: AITask) => tasks.includes(t);

  // Academic/thesis combination — most restrictive, check first
  if (has("rigorous_analysis") && has("graduation_thesis_support")) {
    return "Combined strategy: Apply full academic rigor. Use formal language throughout, discuss methodology and statistical assumptions explicitly, note all limitations clearly, and avoid any overinterpretation. Every interpretive claim must be carefully hedged.";
  }

  // Discover + relationships + build presentation — the richest combination
  if (has("discover_findings") && has("explain_relationships") && has("build_presentation")) {
    return "Combined strategy: Prioritize relationship and cross-tabulation findings as the core of the presentation. Surface the most interesting connections between variables and build the narrative arc around them. The presentation should tell a story of cause and effect, even if only tentative.";
  }

  // Discover + build (no explicit relationships)
  if (has("discover_findings") && has("build_presentation") && !has("explain_relationships")) {
    return "Combined strategy: Identify the strongest and most interesting findings, then organize them into a coherent presentation narrative. Lead with the most impactful finding. Build toward a clear overall message.";
  }

  // Relationships + build
  if (has("explain_relationships") && has("build_presentation") && !has("discover_findings")) {
    return "Combined strategy: Structure the presentation around the most interesting cross-tabulation or comparative finding. Use overall distribution slides as setup, then make the relationship slide the climax of the presentation.";
  }

  return null;
}

// ── Prompt formatter ──────────────────────────────────────────────────────────

export function formatContextForPrompt(ctx: ResearchContext): string {
  const lines: string[] = [];

  // ── RESEARCH MISSION (hypothesis always comes first) ─────────────────────
  const topic = ctx.topic?.trim() ?? "";
  const question = ctx.researchQuestion?.trim() ?? "";
  const hypothesis = ctx.hypothesis.trim();
  if (topic || question || hypothesis) {
    lines.push("=== RESEARCH MISSION ===");
    lines.push("");
    if (topic) lines.push(`Research topic: "${topic}"`);
    if (question) lines.push(`Research question: "${question}"`);
    if (hypothesis) lines.push(`${question ? "Hypothesis" : "Research question / hypothesis"}: "${hypothesis}"`);
    lines.push("");
    lines.push(
      "This research question is your FIRST PRIORITY. Before analyzing any finding, ask:"
    );
    lines.push('• "Does this finding help answer the research question?"');
    lines.push(
      "• Explicitly state whether the data appears to SUPPORT, PARTIALLY SUPPORT, or NOT SUPPORT the hypothesis."
    );
    lines.push(
      '• Use language like: "The data appears to support the hypothesis that…" or'
    );
    lines.push(
      '  "This finding does not directly address the research question, but it reveals…" or'
    );
    lines.push(
      '  "The data does not appear to support the hypothesis — instead, it suggests…"'
    );
    lines.push(
      "• If the data reveals something unexpected not covered by the hypothesis, note it as a discovery."
    );
  } else {
    lines.push("=== RESEARCH DIRECTION ===");
    lines.push("");
    lines.push("No specific research question or hypothesis was provided.");
    lines.push(
      "Explore the data openly — identify what is most interesting or surprising"
    );
    lines.push(
      "without a predetermined direction. Look for patterns that would genuinely"
    );
    lines.push("engage an audience or reveal something unexpected about this group.");
  }

  lines.push("");
  lines.push("=== HOW TO APPROACH THIS ===");
  lines.push("");

  // Research Setting
  const settingLabels = ctx.researchSetting
    .map((s) =>
      s
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
    )
    .join(", ");
  lines.push(`Research setting: ${settingLabels}`);
  for (const s of ctx.researchSetting) {
    lines.push(`• ${SETTING_NOTES[s]}`);
  }
  lines.push("");

  // AI Tasks
  const taskLabels = ctx.aiTasks
    .map((t) =>
      t
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
    )
    .join(", ");
  lines.push(`Tasks: ${taskLabels}`);
  lines.push("Apply ALL of the following task instructions simultaneously:");
  for (const task of ctx.aiTasks) {
    lines.push(`• ${TASK_NOTES[task]}`);
  }
  lines.push("");

  // Combined strategy
  const combinedGuidance = getCombinedTaskGuidance(ctx.aiTasks);
  if (combinedGuidance) {
    lines.push(combinedGuidance);
    lines.push("");
  }

  // Emphasis, Audience, Level
  lines.push(EMPHASIS_NOTES[ctx.aiEmphasis]);
  lines.push("");
  lines.push(AUDIENCE_NOTES[ctx.audience]);
  lines.push("");
  lines.push(LEVEL_NOTES[ctx.studentLevel]);

  return lines.join("\n");
}
