import { expect, it } from "vitest";
import type { Business } from "@aou/shared";
import { businessLanguage, withOutputLanguage } from "../../src/providers/language.js";
import { MockProvider } from "../../src/providers/llm.js";

it("uses the selected content language, with an Arabic fallback for existing businesses", async () => {
  const arabic = { name: "مقهى", description: "قهوة مختصة" } as Business;
  expect(businessLanguage(arabic)).toBe("ar");
  expect(businessLanguage({ ...arabic, intake: { language: "en" } })).toBe("en");
  const provider = new MockProvider(["نتيجة"]);
  await withOutputLanguage(provider, "ar").complete([{ role: "system", content: "Return JSON" }, { role: "user", content: "Business facts" }]);
  expect(provider.calls[0]![0]!.content).toContain("Arabic");
  expect(provider.calls[0]![0]!.content).toContain("Keep JSON keys");
  expect(provider.calls[0]![1]!.content).toBe("Business facts");
});
