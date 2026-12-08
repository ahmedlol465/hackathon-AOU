import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { INTERVIEW_MAX_ANSWERS, brandProfile, type Business, type BrandProfile, type ChatTurn } from "@aou/shared";
import type { LLMProvider } from "../../../providers/llm.js";
import { completeJson } from "../../../providers/structured-output.js";

export const MAX_QUESTIONS = INTERVIEW_MAX_ANSWERS;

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

const sys = (b: Business) => {
  const known = knownFacts(b);
  return `You interview the owner of "${b.name}" (${b.industry}) to build a brand profile. ` +
    `Have a real conversation: acknowledge the latest answer briefly, then ask ONE short, relevant follow-up. Use the full conversation and ask for concrete examples when an answer is vague. Do not invent customer answers, repeat answered questions, or announce completion; the application will confirm completion after saving the profile. Cover: what they sell, audience, tone of voice, what makes them different, competitors, goals, colors.` +
    (known ? `\nThe owner already filled in this form. Do NOT ask about anything it answers; ask for what is missing or for more depth:\n${known}` : "");
};

export function buildInterviewGraph(llm: LLMProvider) {
  const userTurns = (t: ChatTurn[]) => t.filter((x) => x.role === "user").length;

  return new StateGraph(State)
    .addNode("ask", async (s) => {
      const history = s.transcript.map((t) => ({ role: t.role, content: t.content }));
      const q = await llm.complete([{ role: "system", content: sys(s.business) }, ...history,
        { role: "user", content: s.transcript.length ? `(Ask the next question. ${MAX_QUESTIONS - userTurns(s.transcript)} answer slots remain; prioritize missing information.)` : "(Ask the first question.)" }]);
      return { nextQuestion: q.trim() };
    })
    .addNode("buildProfile", async (s) => {
      const convo = s.transcript.map((t) => `${t.role}: ${t.content}`).join("\n");
      const prompt = [
        { role: "system" as const, content: "Return ONLY a JSON object with keys: summary, audience, tone (string[]), valueProps (string[]), competitors (string[]), goals (string[]), colors (string[])." },
        { role: "user" as const, content: `Business: ${s.business.name} (${s.business.industry})\n${knownFacts(s.business)}\n${convo}` },
      ];
      const profile = await completeJson(llm, prompt, brandProfile);
      delete profile.source; // Provenance is determined by the application, never the model.
      delete profile.editedByOwner;
      return { profile };
    })
    .addConditionalEdges(START, (s) => (userTurns(s.transcript) >= MAX_QUESTIONS ? "buildProfile" : "ask"))
    .addEdge("ask", END)
    .addEdge("buildProfile", END)
    .compile();
}

export type InterviewGraph = ReturnType<typeof buildInterviewGraph>;
