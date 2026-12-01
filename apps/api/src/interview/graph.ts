import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { brandProfile, type Business, type BrandProfile, type ChatTurn } from "@aou/shared";
import type { LLMProvider } from "../llm.js";

export const MAX_QUESTIONS = 6;

const State = Annotation.Root({
  business: Annotation<Business>(),
  transcript: Annotation<ChatTurn[]>(),
  nextQuestion: Annotation<string | null>(),
  profile: Annotation<BrandProfile | null>(),
});

const sys = (b: Business) =>
  `You interview the owner of "${b.name}" (${b.industry}) to build a brand profile. ` +
  `Ask ONE short question at a time. Cover: what they sell, audience, tone of voice, what makes them different, competitors, goals, colors.`;

export function extractJson(text: string): unknown {
  const start = text.search(/[{[]/);
  if (start < 0) throw new Error("no JSON in model output");
  const close = text[start] === "{" ? "}" : "]";
  const end = text.lastIndexOf(close);
  if (end <= start) throw new Error("no JSON in model output");
  return JSON.parse(text.slice(start, end + 1));
}

export function buildInterviewGraph(llm: LLMProvider) {
  const userTurns = (t: ChatTurn[]) => t.filter((x) => x.role === "user").length;

  return new StateGraph(State)
    .addNode("ask", async (s) => {
      const history = s.transcript.map((t) => ({ role: t.role, content: t.content }));
      const q = await llm.complete([{ role: "system", content: sys(s.business) }, ...history,
        { role: "user", content: s.transcript.length ? "(Ask the next question.)" : "(Ask the first question.)" }]);
      return { nextQuestion: q.trim() };
    })
    .addNode("buildProfile", async (s) => {
      const convo = s.transcript.map((t) => `${t.role}: ${t.content}`).join("\n");
      const prompt = [
        { role: "system" as const, content: "Return ONLY a JSON object with keys: summary, audience, tone (string[]), valueProps (string[]), competitors (string[]), goals (string[]), colors (string[])." },
        { role: "user" as const, content: `Business: ${s.business.name} (${s.business.industry})\n${convo}` },
      ];
      let lastErr: unknown;
      for (let i = 0; i < 2; i++) {
        try {
          return { profile: brandProfile.parse(extractJson(await llm.complete(prompt))) };
        } catch (e) { lastErr = e; }
      }
      throw new Error(`profile generation failed: ${(lastErr as Error).message}`);
    })
    .addConditionalEdges(START, (s) => (userTurns(s.transcript) >= MAX_QUESTIONS ? "buildProfile" : "ask"))
    .addEdge("ask", END)
    .addEdge("buildProfile", END)
    .compile();
}

export type InterviewGraph = ReturnType<typeof buildInterviewGraph>;
