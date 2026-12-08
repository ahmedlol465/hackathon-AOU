import { INTERVIEW_MAX_ANSWERS, type BrandProfile, type Business, type ChatTurn, type InterviewMode } from "@aou/shared";
import type { LLMProvider } from "../../../providers/llm.js";
import { buildInterviewGraph } from "./interview.js";
import { guidedProfile, guidedQuestion } from "./guided-interview.js";

interface Result { question: ChatTurn | null; profile: BrandProfile | null; mode: InterviewMode }
export async function advanceInterview(llm: LLMProvider, business: Business, transcript: ChatTurn[]): Promise<Result> {
  // Once the provider fails, finish this session without retrying a depleted quota on every answer.
  if (!transcript.some(turn => turn.source === "guided")) {
    try {
      const out = await buildInterviewGraph(llm).invoke({ business, transcript, nextQuestion: null, profile: null });
      if (out.profile) return { profile: out.profile, question: null, mode: "ai" };
      if (!out.nextQuestion?.trim() || out.nextQuestion.length > 1600) throw new Error("Invalid interview question");
      return { profile: null, question: { role: "assistant", source: "ai", content: out.nextQuestion }, mode: "ai" };
    } catch {
      // Only model/graph work is inside this boundary. Storage and ownership failures still propagate.
      console.warn("Interview AI unavailable; continuing with owner-supplied answers in guided mode.");
    }
  }
  const answered = transcript.filter(turn => turn.role === "user").length;
  return answered >= INTERVIEW_MAX_ANSWERS
    ? { question: null, profile: guidedProfile(business, transcript), mode: "guided" }
    : { question: guidedQuestion(business, answered), profile: null, mode: "guided" };
}
