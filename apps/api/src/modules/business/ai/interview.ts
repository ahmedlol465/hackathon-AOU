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
  /** The profile field the question just asked fills, so the next turn knows what is spent. */
  nextField: Annotation<string | null>(),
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
  /** Fields the answers so far already cover; the question must not ask about one of them. */
  covered: z.array(z.enum(PROFILE_FIELDS)).max(PROFILE_FIELDS.length).default([]),
  /** The owner's own phrase this question builds on, copied from their words. */
  anchor: z.string().max(160).default(""),
  question: z.string().max(240).default(""),
}).refine((t) => (t.done ? t.field === "none" && !t.question.trim() : t.field !== "none" && t.question.trim().length > 3),
  "A question must name the field it fills; a finished interview has no question")
  .refine((t) => t.done || !t.covered.includes(t.field as ProfileField), "A covered field cannot be the one the question asks about");
export type InterviewTurn = z.infer<typeof interviewTurn>;

/** Everything the owner has written, in one searchable string, for the anchor check. */
export function ownerWords(b: Business, transcript: ChatTurn[]): string {
  const i = b.intake ?? {};
  return [b.name, b.industry, b.description, b.website, b.country, i.offerings, i.audience, i.tone, i.notes,
    ...transcript.filter((turn) => turn.role === "user").map((turn) => turn.content)].filter(Boolean).join("\n");
}

const flat = (text: string) => text.toLowerCase().replace(/[\u00a0\s]+/g, " ").replace(/[.,،;:!?؟"'«»()\-–—]/g, "").trim();

/**
 * A question is anchored when the phrase it quotes is really in what the owner wrote.
 *
 * An exact substring is the strongest case, but a model quoting an Arabic answer while the form was
 * filled in English can never match on the raw text, so a phrase whose words are mostly present
 * counts too. What this rejects is an anchor that is not there at all: an invented "we sell to
 * dentists". An empty anchor claims nothing to check.
 */
export function anchoredInOwner(turn: InterviewTurn, words: string): boolean {
  const anchor = flat(turn.anchor);
  if (!anchor) return true;
  const haystack = flat(words);
  if (haystack.includes(anchor)) return true;
  const tokens = anchor.split(" ").filter((token) => token.length >= 3);
  if (!tokens.length) return true;
  return tokens.filter((token) => haystack.includes(token)).length / tokens.length >= 0.6;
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
  // Without this the model keeps asking about tone three times: the answers alone do not show what
  // it has already asked.
  const asked = transcript.filter((turn) => turn.role === "assistant" && turn.field).map((turn) => turn.field!);
  const spent = asked.length ? `\nFields you have already asked about, in order: ${asked.join(", ")}. A field you have asked about is spent unless the answer to it was unusable; do not ask it again.` : "";
  return `You interview the owner of "${b.name}" (${b.industry}) to build the brand profile every draft is written from.
Before writing a question, decide which single profile field is weakest for THIS business: ${PROFILE_FIELDS.join(", ")}. Then write one question that fills that field.
Rules:
- First list, in covered, every field the form and the answers already cover, even partly. Do NOT ask about anything it answers; a covered field cannot be the weakest one.
- Ask about each field at most once. If an answer already gave the tone, the audience or a goal, that field is covered and the next question moves on.
- Never ask about a field the sign-up form already answers (what they sell, who their customers are, the tone they typed in). Those are spent before the interview starts.
- Write the question in one script only: Arabic letters for an Arabic question (Latin brand names are fine), Latin letters for an English one. No other alphabet, ever.
- Never assert a detail the owner has not said - decor, colours, competitors, prices, a customer type. If you need one, ask for it plainly instead of stating it as something they want.
- Anchor the question in something the owner actually said: quote or refer to their words ("You said you sell to teachers - how do you reach them today?"). A generic question such as "Who is your audience?" is a failure.
- One question, one sentence, short enough to answer in a sentence. No preamble, no numbered list, no advice.
- Write in the language and the register the owner writes in. If they write Egyptian Arabic, ask in Egyptian Arabic, not formal MSA; if they write English, ask in English. The country does not decide the language - their own words do - and do not mix two languages in one question.
- Finish only when every field is answered or genuinely does not apply to this business, and never before ${MIN_ANSWERS} answers. Then set done true and leave the question empty.
Return ONLY JSON: {done, field, covered, anchor, question}. field is the profile field the question fills, or "none" when done. anchor is the exact phrase of the owner's you are building on, copied from their words. Leave the anchor empty only on the very first question, when the form is all you have.${known ? `\nThe owner already filled in this form:\n${known}` : ""}
The conversation so far:
${said || "(nothing yet)"}${spent}`;
}

/**
 * Fields the sign-up form already answers.
 *
 * The form is the owner's own words about the business, so a question whose answer is sitting in it
 * is the bug he reported: "what does the shop do day-to-day" when the description says exactly that.
 * The model is told this, and the code refuses the field anyway rather than trusting the claim.
 */
export function formAnswers(b: Business): ProfileField[] {
  const i = b.intake ?? {};
  const fields: ProfileField[] = [];
  if ((b.description ?? "").trim().length >= 10) fields.push("summary");
  if ((i.offerings ?? "").trim().length > 0) fields.push("valueProps");
  if ((i.audience ?? "").trim().length > 0) fields.push("audience");
  if ((i.tone ?? "").trim().length > 0) fields.push("tone");
  return fields;
}

/** Scripts that must never appear in a question: a Hebrew letter in an Arabic question is a screenshot. */
const FOREIGN_SCRIPTS = /[\p{Script=Hebrew}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Devanagari}\p{Script=Thai}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** True when the question carries a character from a script this product never writes in. */
export function foreignScript(question: string): boolean {
  return FOREIGN_SCRIPTS.test(question);
}

/**
 * Whether the question asks about a field the owner has already answered.
 *
 * The model reports what it thinks is covered; this catches the case where it reports a field as
 * covered and then asks about it anyway, which is the repetition the interview had before.
 */
function asksCoveredGround(turn: InterviewTurn, transcript: ChatTurn[]): boolean {
  if (turn.done) return false;
  const answered = transcript.filter((entry) => entry.role === "user" && entry.content.trim().length > 0).length;
  // Nothing has been answered yet: the form is all there is, and the model decides what it covers.
  return answered > 0 && turn.covered.includes(turn.field as ProfileField);
}

/** One interview turn, with the anchor verified against the owner's words before it is used. */
/** Fields already asked about in this conversation. */
export function askedFields(transcript: ChatTurn[]): string[] {
  return transcript.filter((turn) => turn.role === "assistant" && turn.field).map((turn) => turn.field!);
}

/** Why a turn cannot be shown to the owner, or null when it can. */
function rejection(turn: InterviewTurn, b: Business, transcript: ChatTurn[]): string | null {
  if (turn.done) return null;
  const words = ownerWords(b, transcript);
  if (foreignScript(turn.question)) return "the question contains characters from another script";
  if (formAnswers(b).includes(turn.field as ProfileField)) return `the sign-up form already answers ${turn.field}`;
  if (askedFields(transcript).includes(turn.field)) return `${turn.field} has already been asked about`;
  if (asksCoveredGround(turn, transcript)) return `the answer already covered ${turn.field}`;
  if (!anchoredInOwner(turn, words)) return "the question is not anchored in the owner's own words";
  return null;
}

export async function nextTurn(llm: LLMProvider, b: Business, transcript: ChatTurn[]): Promise<InterviewTurn> {
  // A user turn is required: Google's OpenAI-compatible endpoint rejects a system-only request.
  const prompt = [{ role: "system" as const, content: interviewPrompt(b, transcript) }, { role: "user" as const, content: "(Ask the next question.)" }];
  const words = ownerWords(b, transcript);
  const turn = await completeJson(llm, prompt, interviewTurn);
  const first = rejection(turn, b, transcript);
  if (!first) return turn;
  // Name the fields that are actually open: a model told "not that one" tends to pick the next
  // forbidden one, which is how the first question got rejected twice and the interview stopped.
  const spent = new Set([...formAnswers(b), ...askedFields(transcript)]);
  const open = PROFILE_FIELDS.filter((field) => !spent.has(field));
  if (!open.length) return { done: true, field: "none", covered: PROFILE_FIELDS.filter((field) => spent.has(field)), anchor: "", question: "" };
  // One repair attempt, with the owner's words, the reason, and the open fields in front of the model.
  const repaired = await completeJson(llm, [...prompt, {
    role: "user" as const,
    content: `That question cannot be asked because ${first}. Ask about one of these fields only: ${open.join(", ")}. Anchor it in a phrase the owner actually used, in their own script. Their words:\n${words.slice(0, 4000)}`,
  }], interviewTurn);
  const second = rejection(repaired, b, transcript);
  if (second) throw new Error(`The interview question was rejected: ${second}`);
  return repaired;
}



/** Which profile field each scripted question fills, in the order they are asked. */
const SCRIPTED_FIELDS: ProfileField[] = ["valueProps", "audience", "tone", "competitors", "goals", "colors"];

/** The field a scripted question fills, so the fallback records what it asked about. */
export function scriptedField(question: string, language?: string): ProfileField | null {
  const index = scriptedQuestions(language).findIndex((q) => q.trim() === question.trim());
  return index < 0 ? null : SCRIPTED_FIELDS[index] ?? null;
}

/**
 * The next scripted question, or null when the plan is finished.
 *
 * It never asks what the sign-up form already answered: a fallback that opens with "what do you
 * sell" after the owner typed exactly that is the pointless question that made the interview feel
 * broken. Questions already in the transcript are skipped for the same reason.
 */
export function nextScriptedQuestion(transcript: ChatTurn[], language?: string, business?: Business): string | null {
  const answered = new Set<string>(business ? formAnswers(business) : []);
  const asked = new Set(transcript.filter((t) => t.role === "assistant").map((t) => t.content.trim()));
  const questions = scriptedQuestions(language);
  const open = SCRIPTED_FIELDS
    .map((field, index) => ({ field, question: questions[index] }))
    .filter((item): item is { field: ProfileField; question: string } => !!item.question && !answered.has(item.field) && !asked.has(item.question.trim()));
  // The first open question that has not been asked: skipping ahead would leave a gap behind it.
  return open[0]?.question ?? null;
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
      // Every field asked or already in the form: there is nothing left to interview about.
      if (answered >= MIN_ANSWERS && [...formAnswers(s.business), ...askedFields(s.transcript)].length >= PROFILE_FIELDS.length) {
        return { profile: await buildProfile(llm, s.business, s.transcript) };
      }
      const turn = await nextTurn(llm, s.business, s.transcript);
      // The model decides when the profile is answerable; the floor and the cap are ours.
      if (turn.done && answered >= MIN_ANSWERS) return { profile: await buildProfile(llm, s.business, s.transcript) };
      const question = turn.done ? scriptedQuestions(businessLanguage(s.business))[answered] ?? null : turn.question.trim();
      if (!question) return { profile: await buildProfile(llm, s.business, s.transcript) };
      return { nextQuestion: question, nextField: turn.done ? null : turn.field };
    })
    .addNode("buildProfile", async (s) => ({ profile: await buildProfile(llm, s.business, s.transcript) }))
    .addConditionalEdges(START, (s) => (userTurns(s.transcript) >= MAX_QUESTIONS ? "buildProfile" : "ask"))
    .addEdge("ask", END)
    .addEdge("buildProfile", END)
    .compile();
}

export type InterviewGraph = ReturnType<typeof buildInterviewGraph>;
