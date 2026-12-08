import type { BrandProfile, Business, ChatTurn, InterviewTopic } from "@aou/shared";
import { businessLanguage } from "../../../providers/language.js";

const topics: InterviewTopic[] = ["offerings", "audience", "tone", "valueProps", "competitors", "goals"];
const questions = {
  ar: [
    "إيه أهم منتج أو خدمة تحب نركز عليها في المحتوى، وليه؟",
    "بالنسبة للجمهور اللي عايز توصله، إيه أهم احتياج أو مشكلة نقدر نساعده فيها؟",
    "تحب طريقة الكلام مع العملاء تبقى عاملة إزاي، وإيه الكلمات اللي نستخدمها أو نتجنبها؟",
    "إيه السبب اللي يخلي العميل يختارك بدل البدائل المتاحة؟",
    "مين البدائل أو المنافسين اللي عملاؤك ممكن يقارنوك بيهم؟ ممكن تقول إنك لسه مش عارف.",
    "إيه أهم نتيجة عايز تحققها من المحتوى في الفترة الجاية؟",
  ],
  en: [
    "Which product or service should the content focus on first, and why?",
    "For the customers you want to reach, what matters most or what problem can you solve?",
    "How should you sound to customers, and which words should we use or avoid?",
    "What would make a customer choose you over the available alternatives?",
    "Which alternatives or competitors might customers compare you with? It is fine if you do not know yet.",
    "What is the main result you want your content to achieve next?",
  ],
};

export function guidedQuestion(business: Business, answered: number): ChatTurn {
  return { role: "assistant", source: "guided", topic: topics[answered]!, content: questions[businessLanguage(business)][answered]! };
}

/** Preserve real answers verbatim. Never fill unknown fields with fictional demo customers or claims. */
export function guidedProfile(business: Business, transcript: ChatTurn[]): BrandProfile {
  const ar = businessLanguage(business) === "ar", intake = business.intake ?? {};
  const answers = new Map<InterviewTopic, string>();
  for (let i = 1; i < transcript.length; i++) {
    const question = transcript[i - 1]!, answer = transcript[i]!;
    if (question.role === "assistant" && question.topic && answer.role === "user") answers.set(question.topic, answer.content);
  }
  const missing = ar ? "لم يحدده صاحب النشاط بعد" : "Not supplied by the owner yet";
  const combine = (...values: (string | undefined)[]) => values.filter(Boolean).join("\n") || missing;
  return {
    source: "guided",
    summary: [business.description || business.name, ar ? "بياناتك وإجاباتك كما وردت، بدون تحليل بالذكاء الاصطناعي:" : "Your details and answers as supplied, without AI analysis:",
      ...transcript.map(turn => `${turn.role === "user" ? (ar ? "إجابة العميل" : "Owner answer") : (ar ? "السؤال" : "Question")}: ${turn.content}`)].join("\n\n"),
    audience: combine(intake.audience, answers.get("audience")),
    tone: [combine(intake.tone, answers.get("tone"))],
    valueProps: [answers.get("valueProps") || missing],
    competitors: answers.has("competitors") ? [answers.get("competitors")!] : [],
    goals: [answers.get("goals") || missing],
    colors: [],
  };
}
