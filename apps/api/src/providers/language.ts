import type { Business } from "@aou/shared";
import type { LLMProvider } from "./llm.js";

export const businessLanguage = (business: Business) => business.intake?.language ?? (/\p{Script=Arabic}/u.test(`${business.description ?? ""} ${business.name}`) ? "ar" : "en");
export function withOutputLanguage(provider: LLMProvider, language: "ar" | "en"): LLMProvider {
  return { complete: (messages) => provider.complete(messages.map((message, index) => index === 0 && message.role === "system" ? {
    ...message,
    content: `${message.content}\nWrite human-readable output in ${language === "ar" ? "Arabic, using clear natural wording suitable for the target country" : "English"}. Keep JSON keys, enum values, identifiers, source URLs and referenced persona names unchanged.`,
  } : message)) };
}
