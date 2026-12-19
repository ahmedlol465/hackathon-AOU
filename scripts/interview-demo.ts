import type { Business, ChatTurn } from "@aou/shared";
import { llmConfigsFromEnv, llmProviderFromEnv } from "../apps/api/src/providers/llm.js";
import { businessLanguage, withOutputLanguage } from "../apps/api/src/providers/language.js";
import { buildInterviewGraph, MAX_QUESTIONS } from "../apps/api/src/modules/business/ai/interview.js";

/**
 * Run the real interview against three different businesses and print the question sequences side
 * by side, so the adaptivity can be judged instead of assumed.
 *
 * It uses whatever LLM_* settings are in the environment (the same ones the API uses), so it costs
 * real model calls: at most three questions-to-cap per business, plus one profile call each.
 *
 *   LLM_API_KEY=... LLM_BASE_URL=... LLM_MODEL=... npx tsx scripts/interview-demo.ts
 *
 * Add `--json` for machine-readable output.
 */
const BUSINESSES: { label: string; business: Business; answers: string[] }[] = [
  {
    label: "Cairo restaurant",
    business: {
      id: "demo-restaurant", ownerId: "demo", createdAt: new Date().toISOString(), autoPublish: false,
      name: "Koshary El Tahrir", industry: "restaurant", country: "EG",
      description: "A koshary place near Tahrir Square, open late, mostly students and taxi drivers.",
      intake: { offerings: "koshary, lentil soup, rice pudding", audience: "students and drivers after midnight", language: "ar" },
    },
    answers: [
      "أنا ببيع كشري وطواجن، واللي بيفرق إننا فاتحين لحد ٣ الفجر ورخيصين.",
      "أغلب اللي بيجي طلبة جامعة وأصحاب التاكسي بعد نص الليل.",
      "عايز الناس تعرف إننا فاتحين بالليل، ومش بحب الكلام الرسمي.",
      "بنكتب بالعامية المصرية، زي ما بنتكلم في المحل.",
      "عايز زيادة الطلبات بعد ١٢ بالليل.",
    ],
  },
  {
    label: "Freelance physiotherapist",
    business: {
      id: "demo-physio", ownerId: "demo", createdAt: new Date().toISOString(), autoPublish: false,
      name: "Nour Physiotherapy", industry: "health", country: "EG",
      description: "Home-visit physiotherapy for post-surgery recovery and sports injuries in New Cairo.",
      intake: { offerings: "home physiotherapy sessions", language: "en" },
    },
    answers: [
      "I do home visits for people recovering from knee and shoulder surgery, plus sports injuries.",
      "Mostly people 35-60 who had surgery and don't want to travel to a clinic.",
      "Calm and clinical, but warm. I don't want to sound like a gym.",
      "My goal is bookings from people who were told they need 8-12 weeks of sessions.",
    ],
  },
  {
    label: "B2B software shop",
    business: {
      id: "demo-b2b", ownerId: "demo", createdAt: new Date().toISOString(), autoPublish: false,
      name: "Sanad Integrations", industry: "software", country: "SA",
      description: "We connect ERPs to local accounting systems for mid-size distributors in Saudi Arabia.",
      intake: { offerings: "ERP integration, data migration", audience: "operations managers at distributors", language: "en" },
    },
    answers: [
      "We integrate ERPs with ZATCA-compliant accounting systems, mostly for distributors doing 50-200M SAR a year.",
      "Our buyers are operations managers, not CTOs. They get audited and hate manual reconciliation.",
      "Technical but plain. We never use the word 'synergy'.",
    ],
  },
];

async function sequence(llm: ReturnType<typeof withOutputLanguage>, business: Business, answers: string[]) {
  const graph = buildInterviewGraph(llm);
  const transcript: ChatTurn[] = [];
  const questions: string[] = [];
  const started = await graph.invoke({ business, transcript, nextQuestion: null, nextField: null, profile: null });
  if (started.nextQuestion) { questions.push(started.nextQuestion); transcript.push({ role: "assistant", content: started.nextQuestion, ...(started.nextField ? { field: started.nextField } : {}) }); }
  let profile = started.profile;
  let answerIndex = 0;
  while (!profile && questions.length < MAX_QUESTIONS && answerIndex < answers.length) {
    const answer = answers[answerIndex++]!;
    transcript.push({ role: "user", content: answer });
    const out = await graph.invoke({ business, transcript, nextQuestion: null, nextField: null, profile: null });
    if (out.profile) { profile = out.profile; break; }
    if (out.nextQuestion) { questions.push(out.nextQuestion); transcript.push({ role: "assistant", content: out.nextQuestion, ...(out.nextField ? { field: out.nextField } : {}) }); }
  }
  return { questions, profile, answersUsed: answerIndex };
}

async function main() {
  const configs = llmConfigsFromEnv();
  const provider = llmProviderFromEnv();
  if (!configs || !provider) {
    console.error("No LLM configured. Set LLM_PROVIDERS_JSON (or LLM_API_KEY with LLM_BASE_URL / LLM_MODEL) and run again.");
    process.exitCode = 2;
    return;
  }
  const results: { label: string; questions: string[]; answersUsed: number; profile: unknown; error?: string }[] = [];
  for (const [index, { label, business, answers }] of BUSINESSES.entries()) {
    if (index) await new Promise((resolve) => setTimeout(resolve, 3000)); // free tiers rate-limit bursts
    const llm = withOutputLanguage(provider, businessLanguage(business));
    try {
      const { questions, profile, answersUsed } = await sequence(llm, business, answers);
      results.push({ label, questions, answersUsed, profile });
    } catch (error) {
      // A rejected question is the guard working, not a crash: say which, and keep the questions asked so far.
      results.push({ label, questions: [], answersUsed: 0, profile: null, error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }
  for (const result of results) {
    console.log(`\n=== ${result.label} - ${result.questions.length} questions, ${result.answersUsed} answers`);
    result.questions.forEach((question, index) => console.log(`  ${index + 1}. ${question}`));
    if (result.error) console.log(`  stopped: ${result.error}`);
    console.log(`  profile: ${result.profile ? "built" : "not reached"}`);
  }
  // The point of the change: two businesses must not walk the same script.
  const firsts = new Set(results.map((result) => result.questions[0]));
  console.log(`\n${results.length} businesses, ${firsts.size} distinct opening questions.`);
}

void main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
