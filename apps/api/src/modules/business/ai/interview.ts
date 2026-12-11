import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { brandProfile, type Business, type BrandProfile, type ChatTurn } from "@aou/shared";
import type { LLMProvider } from "../../../providers/llm.js";
import { completeJson } from "../../../providers/structured-output.js";
import { extractJson } from "../../../lib/parse-json.js";
import { z } from "zod";
import { ADAPTIVE_INTERVIEW } from "../../intelligence/prompts.js";

export const MAX_QUESTIONS = 6;
export const MIN_ADAPTIVE_ANSWERS = 3;
export const MAX_ADAPTIVE_ANSWERS = 10;

/**
 * The interview that runs when the model cannot answer: an outage, an exhausted quota,
 * or no key at all. It covers the same ground as the model, in the same order, so the
 * owner always reaches a brand profile.
 */
export const SCRIPTED_QUESTIONS = [
  "What exactly do you sell, and what makes it different from the closest alternative your customers have?",
  "Who is your ideal customer, and what are they trying to get done when they buy from you?",
  "How would you describe the voice your posts should have?",
  "Who are your main competitors, and what do customers say they prefer about you?",
  "What are your goals for the next three months: sales, followers, bookings, or something else?",
  "Which colours and visual cues should always appear in your content?",
] as const;

/** The same six questions in Arabic, in the same order. */
export const SCRIPTED_QUESTIONS_AR = [
  "ما الذي تبيعه بالضبط، وما الذي يجعله مختلفًا عن أقرب بديل متاح لعملائك؟",
  "من هو عميلك المثالي، وما الذي يحاول إنجازه عندما يشتري منك؟",
  "كيف تصف النبرة التي تريد أن تكون عليها منشوراتك؟",
  "من هم منافسوك الرئيسيون، وما الذي يقول العملاء إنهم يفضلونه فيك؟",
  "ما أهدافك للثلاثة أشهر القادمة: المبيعات، أو عدد المتابعين، أو الحجوزات، أو شيء آخر؟",
  "ما الألوان والإشارات البصرية التي يجب أن تظهر دائمًا في محتواك؟",
] as const;

/** The scripted questions for a language, or English when it is missing or unsupported. */
export function scriptedQuestions(language?: string): readonly [string, ...string[]] {
  return language === "ar" ? SCRIPTED_QUESTIONS_AR : SCRIPTED_QUESTIONS;
}

const State = Annotation.Root({
  business: Annotation<Business>(),
  transcript: Annotation<ChatTurn[]>(),
  nextQuestion: Annotation<string | null>(),
  profile: Annotation<BrandProfile | null>(),
  finished: Annotation<boolean>({ reducer: (_, value) => value, default: () => false }),
});

/** The sign-up form, as text the model can use, so the interview does not re-ask what is known. */
export function knownFacts(b: Business): string {
  const i = b.intake ?? {};
  const rows: [string, string | undefined][] = [
    ["Description", b.description], ["Country", b.country], ["Website", b.website],
    ["Sells", i.offerings], ["Target customers", i.audience], ["Tone of voice", i.tone], ["Other notes", i.notes],
  ];
  return rows.filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`).join("\n");
}

/**
 * The question order the interview follows, starting with the one that would be asked first.
 *
 * It is given to the model as well: the model then continues this plan instead of opening
 * with a question the owner has already been asked, and the two paths cannot drift apart.
 */
export function plannedQuestions(): string {
  return SCRIPTED_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join("\n");
}

const sys = (b: Business) => {
  const known = knownFacts(b);
  return `You interview the owner of "${b.name}" (${b.industry}) to build a brand profile. ` +
    `Ask ONE short question at a time. Cover: what they sell, audience, tone of voice, what makes them different, competitors, goals, colors.` +
    (known ? `\nThe owner already filled in this form. Do NOT ask about anything it answers; ask for what is missing or for more depth:\n${known}` : "") +
    `\n${ADAPTIVE_INTERVIEW}`;
};

/** The next scripted question, or null when the plan is finished. */
export function nextScriptedQuestion(transcript: ChatTurn[], language?: string): string | null {
  const asked = transcript.filter((t) => t.role === "assistant").length;
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const previous = new Set(transcript.filter(turn => turn.role === "assistant").map(turn => normalize(turn.content)));
  return scriptedQuestions(language).find((question, index) => index >= asked && !previous.has(normalize(question)) && !previous.has(normalize(SCRIPTED_QUESTIONS[index]!)) && !previous.has(normalize(SCRIPTED_QUESTIONS_AR[index]!))) ?? null;
}

const words = (text: string) => text.split(/[,،;\n]+/).map((part) => part.trim()).filter(Boolean).slice(0, 10);

/**
 * A profile built from the answers alone, used when the model never answered.
 *
 * It repeats what the owner said and never invents a tone, a competitor or a colour:
 * a field they did not cover says so, so the plan built on it can be corrected.
 */
export function profileFromAnswers(b: Business, transcript: ChatTurn[], language?: string): BrandProfile {
  const answers = transcript.filter((t) => t.role === "user").map((t) => t.content.trim()).filter(Boolean);
  const paired = new Map<number, string>();
  for (let i = 1; i < transcript.length; i++) {
    if (transcript[i]?.role !== "user" || transcript[i - 1]?.role !== "assistant") continue;
    const index = [...SCRIPTED_QUESTIONS].findIndex((question, n) => question === transcript[i - 1]!.content || SCRIPTED_QUESTIONS_AR[n] === transcript[i - 1]!.content);
    if (index >= 0) paired.set(index, transcript[i]!.content);
  }
  const at = (index: number) => paired.get(index) ?? "";
  const list = (index: number, fallback: string[]) => {
    const items = words(at(index));
    return items.length ? items : fallback;
  };
  const notDescribed = language === "ar" ? "لم يُوصف بعد" : "not described yet";
  const audienceFallback = language === "ar"
    ? /\p{Script=Arabic}/u.test(b.industry) ? `عملاء ${b.industry}، لم يُوصف بعد` : "عملاء لم يُوصفوا بعد"
    : `${b.industry} customers, ${notDescribed}`;
  const builtFrom = language === "ar"
    ? "بُني من مقابلة الإعداد دون النموذج"
    : "Built from the onboarding interview without the model";
  const spoken = answers.join(" ").slice(0, 900);
  return brandProfile.parse({
    summary: `${b.name} (${b.industry}). ${builtFrom}${spoken ? `: ${spoken}` : ""}`.slice(0, 1200),
    audience: at(1) || b.intake?.audience || audienceFallback,
    tone: list(2, [b.intake?.tone ?? notDescribed]),
    valueProps: list(0, [notDescribed]),
    competitors: list(3, []),
    goals: list(4, [notDescribed]),
    colors: words(at(5)).slice(0, 10),
  });
}

export function buildInterviewGraph(llm: LLMProvider) {
  const userTurns = (t: ChatTurn[]) => t.filter((x) => x.role === "user").length;

  return new StateGraph(State)
    .addNode("ask", async (s) => {
      const history = s.transcript.map((t) => ({ role: t.role, content: t.content }));
      const q = await llm.complete([{ role: "system", content: sys(s.business) }, ...history,
        { role: "user", content: s.transcript.length ? "(Ask the next question.)" : "(Ask the first question.)" }]);
      let decision: { done: boolean; question: string; reason: string };
      try { decision = z.object({ done: z.boolean(), question: z.string().max(1000), reason: z.string().min(1).max(1000) }).parse(extractJson(q)); }
      catch {
        // Older/smaller providers may return a plain question. Preserve this representation,
        // but never accept malformed JSON as a question or pretend it decided to finish.
        if (q.trim().startsWith("[") || q.trim().startsWith("{") || !q.trim() || q.length > 1000) throw new Error("Invalid interview decision");
        decision = { done: userTurns(s.transcript) >= MAX_QUESTIONS, question: q.trim(), reason: "Plain-question compatibility mode" };
      }
      if (decision.done && userTurns(s.transcript) >= MIN_ADAPTIVE_ANSWERS) return { finished: true, nextQuestion: null };
      const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      const duplicate = !decision.question.trim() || s.transcript.some(turn => turn.role === "assistant" && normalize(turn.content) === normalize(decision.question));
      const next = duplicate ? nextScriptedQuestion(s.transcript, s.business.intake?.language) : decision.question.trim();
      if (!next) return { finished: true, nextQuestion: null };
      return { nextQuestion: next, finished: false };
    })
    .addNode("buildProfile", async (s) => {
      const convo = s.transcript.map((t) => `${t.role}: ${t.content}`).join("\n");
      const prompt = [
        { role: "system" as const, content: "Return ONLY a JSON object with keys: summary, audience, tone (string[]), valueProps (string[]), competitors (string[]), goals (string[]), colors (string[]). Use only owner-provided facts. Mark unresolved fields as not supplied; never invent a competitor, tone, goal or claim to make the profile appear complete." },
        { role: "user" as const, content: `Business: ${s.business.name} (${s.business.industry})\n${knownFacts(s.business)}\n${convo}` },
      ];
      return { profile: await completeJson(llm, prompt, brandProfile) };
    })
    .addConditionalEdges(START, (s) => (userTurns(s.transcript) >= MAX_ADAPTIVE_ANSWERS ? "buildProfile" : "ask"))
    .addConditionalEdges("ask", (s) => s.finished ? "buildProfile" : END)
    .addEdge("buildProfile", END)
    .compile();
}

export type InterviewGraph = ReturnType<typeof buildInterviewGraph>;
