import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { z } from "zod";
import { brandProfile, type Business, type BrandProfile, type ChatTurn } from "@aou/shared";
import type { LLMProvider } from "../../../providers/llm.js";
import { businessLanguage } from "../../../providers/language.js";
import { completeJson } from "../../../providers/structured-output.js";

/** The fields the brand profile is built from; each question fills the weakest of them. */
export const PROFILE_FIELDS = ["summary", "audience", "tone", "valueProps", "competitors", "goals", "colors"] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

/**
 * How many answers the interview needs before it may finish.
 *
 * The interview ends when the model says the profile is answerable, not after a fixed count: a
 * business whose sign-up form is full needs a couple of questions, one that described itself in a
 * line may need eight. Two is the floor, so there is always a conversation; the cap keeps a model
 * that never stops asking from spending without bound.
 */
export const MIN_ANSWERS = 2;
export const MAX_QUESTIONS = 9;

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
 * The question order the scripted interview follows.
 *
 * It is the fallback only. The model is never given this list: a fixed plan is what made every
 * business get the same six questions, in the same order, whatever it had already said.
 */
export function plannedQuestions(): string {
  return SCRIPTED_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join("\n");
}

/** One turn of the adaptive interview: the gap it fills, the owner's words it builds on, the question. */
const interviewTurn = z.object({
  done: z.boolean(),
  field: z.enum([...PROFILE_FIELDS, "none"]),
  /** The owner's own phrase this question builds on, copied from their words. */
  anchor: z.string().max(160).default(""),
  question: z.string().max(240).default(""),
}).refine((t) => (t.done ? t.field === "none" && !t.question.trim() : t.field !== "none" && t.question.trim().length > 3),
  "A question must name the field it fills; a finished interview has no question");
export type InterviewTurn = z.infer<typeof interviewTurn>;

/** Everything the owner has written, in one searchable string, for the anchor check. */
export function ownerWords(b: Business, transcript: ChatTurn[]): string {
  const i = b.intake ?? {};
  return [b.name, b.industry, b.description, b.website, b.country, i.offerings, i.audience, i.tone, i.notes,
    ...transcript.filter((turn) => turn.role === "user").map((turn) => turn.content)].filter(Boolean).join("\n");
}

const flat = (text: string) => text.toLowerCase().replace(/[\u00a0\s]+/g, " ").replace(/[.,،;:!?؟"'«»()\-–—]/g, "").trim();

/** A question is anchored when the phrase it quotes is really in what the owner wrote. */
export function anchoredInOwner(turn: InterviewTurn, words: string): boolean {
  const anchor = flat(turn.anchor);
  return !anchor || flat(words).includes(anchor);
}

/**
 * The interview prompt.
 *
 * It carries the sign-up form, the conversation so far and the fields the profile needs, and asks
 * the model to choose the weakest field itself. No question list: the question has to come out of
 * what this owner said, which is the difference between "you said you work with teachers, how do
 * you reach them today?" and "who is your audience?".
 */
export function interviewPrompt(b: Business, transcript: ChatTurn[]): string {
  const known = knownFacts(b);
  const said = transcript.map((turn) => `${turn.role === "assistant" ? "You asked" : "They answered"}: ${turn.content}`).join("\n");
  return `You interview the owner of "${b.name}" (${b.industry}) to build the brand profile every draft is written from.
Before writing a question, decide which single profile field is weakest for THIS business: ${PROFILE_FIELDS.join(", ")}. Then write one question that fills that field.
Rules:
- Never ask for anything the sign-up form or an earlier answer already covers. Do NOT ask about anything it answers; if a field is answered, it is not the weakest one.
- Anchor the question in something the owner actually said: quote or refer to their words ("You said you sell to teachers - how do you reach them today?"). A generic question such as "Who is your audience?" is a failure.
- One question, one sentence, short enough to answer in a sentence. No preamble, no numbered list, no advice.
- Write in the language and the register the owner writes in. If they write Egyptian Arabic, ask in Egyptian Arabic, not formal MSA.
- Finish only when every field is answered or genuinely does not apply to this business, and never before ${MIN_ANSWERS} answers. Then set done true and leave the question empty.
Return ONLY JSON: {done, field, anchor, question}. field is the profile field the question fills, or "none" when done. anchor is the exact phrase of the owner's you are building on, copied from their words, or "" only when they have said nothing yet.${known ? `\nThe owner already filled in this form:\n${known}` : ""}
The conversation so far:
${said || "(nothing yet)"}`;
}

/** One interview turn, with the anchor verified against the owner's words before it is used. */
export async function nextTurn(llm: LLMProvider, b: Business, transcript: ChatTurn[]): Promise<InterviewTurn> {
  const prompt = [{ role: "system" as const, content: interviewPrompt(b, transcript) }];
  const words = ownerWords(b, transcript);
  const turn = await completeJson(llm, prompt, interviewTurn);
  if (anchoredInOwner(turn, words)) return turn;
  // One repair attempt, with the owner's words in front of the model, before the scripted fallback.
  const repaired = await completeJson(llm, [...prompt, {
    role: "user" as const,
    content: `The anchor "${turn.anchor}" does not appear in what the owner wrote. Copy a phrase they actually used, or leave the anchor empty only if they have said nothing yet. Their words:\n${words.slice(0, 4000)}`,
  }], interviewTurn);
  if (!anchoredInOwner(repaired, words)) throw new Error("The question was not anchored in the owner's own words");
  return repaired;
}



/** The next scripted question, or null when the plan is finished. */
export function nextScriptedQuestion(transcript: ChatTurn[], language?: string): string | null {
  const asked = transcript.filter((t) => t.role === "assistant").length;
  return scriptedQuestions(language)[asked] ?? null;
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
  const at = (index: number) => answers[index] ?? "";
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

/** The profile, from the form and the conversation. Fields nobody covered are stated as unknown, never invented. */
async function buildProfile(llm: LLMProvider, business: Business, transcript: ChatTurn[]): Promise<BrandProfile> {
  const convo = transcript.map((t) => `${t.role}: ${t.content}`).join("\n");
  const prompt = [
    { role: "system" as const, content: "Return ONLY a JSON object with keys: summary, audience, tone (string[]), valueProps (string[]), competitors (string[]), goals (string[]), colors (string[]). Use only what the form and the conversation say; where something was never covered, say it is not described yet instead of inventing it." },
    { role: "user" as const, content: `Business: ${business.name} (${business.industry})\n${knownFacts(business)}\n${convo}` },
  ];
  return completeJson(llm, prompt, brandProfile);
}

export function buildInterviewGraph(llm: LLMProvider) {
  const userTurns = (t: ChatTurn[]) => t.filter((x) => x.role === "user").length;

  return new StateGraph(State)
    .addNode("ask", async (s) => {
      const answered = userTurns(s.transcript);
      const turn = await nextTurn(llm, s.business, s.transcript);
      // The model decides when the profile is answerable; the floor and the cap are ours.
      if (turn.done && answered >= MIN_ANSWERS) return { profile: await buildProfile(llm, s.business, s.transcript) };
      const question = turn.done ? scriptedQuestions(businessLanguage(s.business))[answered] ?? null : turn.question.trim();
      if (!question) return { profile: await buildProfile(llm, s.business, s.transcript) };
      return { nextQuestion: question };
    })
    .addNode("buildProfile", async (s) => ({ profile: await buildProfile(llm, s.business, s.transcript) }))
    .addConditionalEdges(START, (s) => (userTurns(s.transcript) >= MAX_QUESTIONS ? "buildProfile" : "ask"))
    .addEdge("ask", END)
    .addEdge("buildProfile", END)
    .compile();
}

export type InterviewGraph = ReturnType<typeof buildInterviewGraph>;
