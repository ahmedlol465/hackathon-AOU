/** Local demo server: in-memory store, scripted fake LLM, placeholder images. No keys, no network. For the web UI and screenshots only. */
import { createApp } from "./app.js";
import { MockImageProvider } from "./providers/images.js";
import { MockProvider, type LlmMessage } from "./providers/llm.js";
import { makePostHandler } from "./modules/posts/ai/handler.js";
import { InlineQueue } from "./jobs/post-queue.js";
import { MemoryStore } from "./storage/index.js";

const QUESTIONS = [
  "What do you sell, and what is your best seller?",
  "Who is your ideal customer?",
  "How would you describe your brand's voice?",
  "What makes you different from nearby competitors?",
  "Who do you compete with?",
  "What do you want to achieve in the next 3 months?",
];
const profile = { summary: "A neighbourhood coffee shop serving specialty beans in a warm, relaxed space.", audience: "Young professionals and students within walking distance", tone: ["warm", "friendly", "playful"], valueProps: ["Freshly roasted beans", "Cozy space to work", "Local and independent"], competitors: ["Big chain cafes"], goals: ["More weekday foot traffic", "Grow Instagram to 5k followers"], colors: ["#7b4a2d", "#f2e6d8"] };
const strategy = { positioning: "The cozy, independent coffee spot where your day starts well.", pillars: [{ name: "Behind the beans", description: "Roasting, sourcing and the people involved" }, { name: "Cozy moments", description: "Customer stories and the space" }, { name: "Offers", description: "Seasonal drinks and loyalty deals" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["Follower growth", "Weekly store visits from social"] };
const cal = Array.from({ length: 12 }, (_, i) => ({ day: i * 2 + (i % 2), channel: i % 3 === 0 ? "facebook" : "instagram", pillar: strategy.pillars[i % 3]!.name, topic: ["Meet our roaster", "Winter menu is here", "Study spot of the week", "Latte art Friday", "How we pick our beans", "Bring a friend, get a cookie"][i % 6]! }));
const post = { headline: "Winter warmth, one cup at a time", body: "Our new winter menu is here: spiced hazelnut latte, orange mocha and a slow-brewed cinnamon cold brew.\n\nCome in, grab the corner seat, and stay a while.", hashtags: ["#wintermenu", "#specialtycoffee", "#cozy"], imagePrompt: "a steaming latte on a wooden table by a rainy window" };
const post2 = { ...post, headline: "Your study corner just got warmer", body: "Exams season? The corner seat is waiting: spiced hazelnut latte, free refills on filter coffee after 4pm, and the quietest wifi in the neighbourhood.\n\nBring your notes, stay a while.", hashtags: ["#wintermenu", "#studyspot", "#specialtycoffee"] };
const personas = [{ name: "Laila, the regular", segment: "Stops by before work", goal: "Fast reliable coffee", objection: "No clear benefit", evidenceIds: [], assumptions: ["Demo hypothesis: convenience matters"] }, { name: "Karim, the student", segment: "Looking for a study spot", goal: "Quiet seating", objection: "Unclear suitability for study", evidenceIds: [], assumptions: ["Demo hypothesis: a quiet space matters"] }];
let creatives = 0;

let q = 0;
const llm = new MockProvider((m: LlmMessage[]) => {
  const sys = m[0]?.content ?? "";
  if (sys.startsWith("Return ONLY a JSON object with keys: summary")) return JSON.stringify(profile);
  if (sys.startsWith("You are a marketing strategist")) return JSON.stringify(strategy);
  if (sys.startsWith("You plan a social")) return JSON.stringify(cal);
  if (sys.startsWith("You are a marketing researcher")) return "- Winter drinks trend in the evening\n- Cozy visuals do well on Instagram";
  if (sys.startsWith("You are a local culture advisor")) return "- Warm, family-friendly framing fits Egypt\n- Avoid alcohol references; keep food halal-friendly";
  if (sys.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
  if (sys.startsWith("You are an audience strategist")) return JSON.stringify(personas);
  if (sys.startsWith("You are a cultural auditor")) {
    const input = JSON.parse(m[1]!.content);
    return JSON.stringify({ findings: [], consistency: (input.reviews ?? []).filter((r: { status: string }) => r.status === "complete").map((r: { persona: string }) => ({ persona: r.persona, consistent: true, reason: "Demo review matches the persona's goal" })) });
  }
  if (sys.startsWith("You are a combination editor")) return JSON.stringify({ content: m[1]?.content.includes('"previousDraft"') ? { ...post, headline: "Your study corner just got warmer" } : post, rationale: "Demo revision: clarify the seating angle without inventing prices or offers." });
  if (sys.startsWith("You are a persona reviewer")) return m[1]?.content.includes("Laila") ? JSON.stringify({ approve: false, opinion: "The benefit for a regular visitor is unclear.", scores: { clarity: 3, relevance: 2, trust: 4 } }) : JSON.stringify({ approve: true, opinion: "The study corner angle fits my needs.", scores: { clarity: 4, relevance: 5, trust: 4 } });
  if (sys.startsWith("You are a copywriter")) { creatives++; return JSON.stringify(creatives === 1 ? post : post2); }
  return QUESTIONS[q++ % QUESTIONS.length]!;
});

const store = new MemoryStore();
const queue = new InlineQueue();
const handler = makePostHandler(store, llm);
const config = { port: Number(process.env.PORT ?? 3000), jwtSecret: "demo-secret-demo-secret" };
const app = createApp({ store, config, llm, queue: { enqueue: async (id) => { setTimeout(() => void handler(id).catch(() => undefined), 1500); } }, images: new MockImageProvider() });
void queue;
app.listen(config.port, () => console.log(`demo api on :${config.port}`));
