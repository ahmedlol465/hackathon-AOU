import type { BrandProfile, PostContent, Strategy } from "@aou/shared";
import type { LLMProvider, LlmMessage } from "../providers/llm.js";
import type { ImageProvider } from "../providers/images.js";

const fixtures = {
  en: {
    questions: ["What do you sell, and which product matters most?", "Who do you want to reach?", "What should your brand sound like?", "What makes your business different?", "Who are your competitors?", "What would you like to achieve next?"],
    profile: { summary: "An independent neighborhood coffee shop with specialty beans and quiet study seating.", audience: "University students and people working nearby", tone: ["warm", "clear"], valueProps: ["Specialty coffee", "Quiet seating", "Local and independent"], competitors: ["Nearby chain cafes"], goals: ["More weekday visits", "Introduce the winter menu"], colors: ["#265d48", "#f7f6f1"] } satisfies BrandProfile,
    strategy: { positioning: "A thoughtful coffee break and a quiet place to focus.", pillars: [{ name: "Behind the beans", description: "People, sourcing and craft" }, { name: "Study moments", description: "Practical details about the space" }, { name: "Seasonal menu", description: "Discover this season's drinks" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["Recorded store visits", "Published-post engagement"] } satisfies Strategy,
    topics: ["Meet the roaster", "A quieter study break", "Discover our winter menu", "The story behind your cup", "Your neighborhood coffee stop", "A thoughtful start to the week"],
    market: "## Demo market notes\n- A quieter space may matter to students seeking a study break.\n- Practical details could make the offer easier to understand.\n\nThese are scripted hypotheses. No live market research was performed.",
    culture: "## Demo cultural context\n- Use clear, welcoming language suitable for a local Egyptian audience.\n- Avoid assuming everyone shares the same routine or preferences.\n\nThis is a scripted example, not cultural clearance.",
    personas: [{ name: "Laila", segment: "A regular stopping by before work", goal: "A clear reason to visit", objection: "Vague benefits", evidenceIds: [] as string[], assumptions: ["Demo hypothesis: convenience may matter"] }, { name: "Karim", segment: "A student seeking a place to focus", goal: "Understand whether the space suits studying", objection: "Missing practical details", evidenceIds: [] as string[], assumptions: ["Demo hypothesis: quiet seating may matter"] }],
    titles: ["A warmer moment in your day", "Your next coffee break, with room to focus", "A quiet corner for your winter routine", "Bring your ideas. Find your coffee corner."],
    bodies: ["Discover our winter coffee menu in a welcoming neighborhood space. Take a moment for yourself.", "Looking for a study break? Discover our winter menu and a quiet place to settle in. Ask our team about seating before your visit.", "Your study break deserves a little warmth. Explore the winter menu, find a quiet corner, and ask our team which seating works for you.", "Coffee, a quiet corner, and space for your next idea. Explore our winter menu and ask our team about study-friendly seating before you visit."],
    rationales: ["Initial synthesis of the brief, brand context and scripted research hypotheses.", "Clarified who the message is for after the first frozen-draft reviews.", "Made the practical seating detail explicit without inventing opening times, prices or offers.", "Refined the invitation using all round-three feedback. The final draft still needs human review."],
    opinions: [["The invitation is welcoming, but I cannot see a practical reason to visit.", "I need to know whether this space suits a study break."], ["The benefit is clearer; the invitation could be more direct.", "The seating detail helps. I would prefer a short, practical invitation."], ["The message explains the visit without adding unverified claims.", "The quiet seating context fits my stated goal, with a practical question before visiting."]],
    consistency: "This scripted review stays aligned with the persona's fixed goal and barrier.",
  },
  ar: {
    questions: ["ماذا تبيع، وما المنتج الأهم في نشاطك؟", "من الجمهور الذي تريد الوصول إليه؟", "كيف تريد أن تبدو نبرة علامتك؟", "ما الذي يميّز نشاطك عن الآخرين؟", "من أبرز منافسيك؟", "ما الهدف الذي تريد تحقيقه في الفترة المقبلة؟"],
    profile: { summary: "مقهى مستقل في الحي يقدم قهوة مختصة ومساحة هادئة للدراسة والعمل.", audience: "طلاب الجامعات والعاملون بالقرب من المقهى", tone: ["ودودة", "واضحة"], valueProps: ["قهوة مختصة", "جلسات هادئة", "علامة محلية مستقلة"], competitors: ["سلاسل المقاهي القريبة"], goals: ["زيادة الزيارات خلال الأسبوع", "التعريف بقائمة الشتاء"], colors: ["#265d48", "#f7f6f1"] } satisfies BrandProfile,
    strategy: { positioning: "استراحة قهوة مدروسة ومساحة هادئة للتركيز.", pillars: [{ name: "وراء حبوب القهوة", description: "الأشخاص والمصادر وحرفة التحضير" }, { name: "لحظات الدراسة", description: "تفاصيل عملية عن المكان" }, { name: "قائمة الموسم", description: "التعرّف على مشروبات الموسم" }], channels: ["instagram", "facebook"], postsPerWeek: 3, kpis: ["زيارات المقهى المسجّلة", "تفاعل المنشورات المنشورة"] } satisfies Strategy,
    topics: ["تعرّف على محمّص القهوة", "استراحة دراسة أكثر هدوءًا", "اكتشف قائمة الشتاء", "الحكاية وراء فنجانك", "استراحة القهوة في حيّك", "بداية أسبوع على مهل"],
    market: "## ملاحظات سوق تجريبية\n- قد تهم المساحة الهادئة الطلاب الباحثين عن استراحة للدراسة.\n- قد تجعل التفاصيل العملية الرسالة أسهل في الفهم.\n\nهذه فرضيات مكتوبة للعرض التجريبي. لم يُجرَ بحث سوق مباشر.",
    culture: "## سياق ثقافي تجريبي\n- استخدم لغة واضحة ومرحّبة تناسب جمهورًا محليًا في مصر.\n- تجنّب افتراض أن الجميع لديهم الروتين نفسه أو التفضيلات نفسها.\n\nهذا مثال تجريبي، ولا يمثل اعتمادًا ثقافيًا للمحتوى.",
    personas: [{ name: "ليلى", segment: "عميلة معتادة تمر قبل العمل", goal: "معرفة سبب واضح للزيارة", objection: "فوائد غير محددة", evidenceIds: [] as string[], assumptions: ["فرضية تجريبية: قد تكون سهولة الزيارة مهمة"] }, { name: "كريم", segment: "طالب يبحث عن مكان للتركيز", goal: "معرفة مدى ملاءمة المكان للدراسة", objection: "غياب التفاصيل العملية", evidenceIds: [] as string[], assumptions: ["فرضية تجريبية: قد تكون الجلسات الهادئة مهمة"] }],
    titles: ["لحظة دفء في يومك", "استراحة قهوتك القادمة، ومساحة للتركيز", "ركن هادئ لروتينك الشتوي", "أحضر أفكارك، واعثر على ركن قهوتك."],
    bodies: ["اكتشف قائمة القهوة الشتوية في مساحة محلية مرحّبة. خذ لنفسك لحظة على مهل.", "تبحث عن استراحة للدراسة؟ اكتشف قائمة الشتاء ومساحة هادئة للجلوس. اسأل فريقنا عن الجلسات قبل زيارتك.", "استراحة دراستك تستحق بعض الدفء. جرّب قائمة الشتاء، وابحث عن ركن هادئ، واسأل فريقنا عن الجلسة المناسبة لك.", "قهوة، وركن هادئ، ومساحة لفكرتك القادمة. اكتشف قائمة الشتاء واسأل فريقنا عن الجلسات الملائمة للدراسة قبل الزيارة."],
    rationales: ["المسودة الأولى تجمع الطلب وسياق العلامة وفرضيات البحث التجريبية.", "وُضّح الجمهور المستهدف بعد مراجعة النسخة الثابتة في الجولة الأولى.", "أُضيفت تفاصيل عملية عن الجلسات دون اختراع مواعيد أو أسعار أو عروض.", "حُسّنت الدعوة إلى الزيارة بناءً على جميع آراء الجولة الثالثة. تحتاج النسخة النهائية إلى مراجعة المستخدم."],
    opinions: [["الدعوة ودودة، لكنني لا أرى سببًا عمليًا واضحًا للزيارة.", "أحتاج إلى معرفة مدى ملاءمة المكان لاستراحة الدراسة."], ["الفائدة أوضح الآن، ويمكن أن تكون الدعوة أكثر مباشرة.", "تفصيل الجلسات مفيد. أفضل دعوة قصيرة وعملية."], ["الرسالة توضّح الزيارة دون إضافة ادعاءات غير متحقق منها.", "سياق الجلسات الهادئة مناسب لهدفي، مع سؤال عملي قبل الزيارة."]],
    consistency: "تظل هذه المراجعة التجريبية متسقة مع هدف الشخصية وعائقها الثابتين.",
  },
};

/** Scripted provider lives only in the demo entry point. Uses the real graph/checkpoint implementation. */
export class DemoModel implements LLMProvider {
  constructor(private delayMs = 1100) {}
  async complete(messages: LlmMessage[]) {
    const system = messages[0]?.content ?? "";
    const f = fixtures[system.includes("Write human-readable output in Arabic") ? "ar" : "en"];
    const input = () => JSON.parse(messages[1]!.content) as Record<string, unknown>;
    const postAt = (version: number): PostContent => ({ headline: f.titles[version]!, body: f.bodies[version]!, hashtags: f === fixtures.ar ? ["#قهوة_مختصة", "#استراحة_دراسة"] : ["#specialtycoffee", "#studybreak"], imagePrompt: f === fixtures.ar ? "فنجان قهوة على طاولة خشبية، دفتر ملاحظات وضوء طبيعي هادئ" : "Coffee on a wooden table, notebook, soft natural light" });
    if (system.startsWith("You interview")) {
      // The demo has six questions to give; the interview ends when they run out.
      const answered = (system.match(/They answered:/g) ?? []).length;
      const question = f.questions[answered];
      return question
        ? JSON.stringify({ done: false, field: "audience", anchor: "", question })
        : JSON.stringify({ done: true, field: "none", anchor: "", question: "" });
    }
    if (system.startsWith("Return ONLY a JSON object with keys: summary")) return JSON.stringify(f.profile);
    if (system.startsWith("You are a marketing strategist")) return JSON.stringify(f.strategy);
    if (system.startsWith("You plan a social")) return JSON.stringify(Array.from({ length: 12 }, (_, index) => ({ day: index * 2, channel: index % 3 ? "instagram" : "facebook", pillar: f.strategy.pillars[index % 3]!.name, topic: f.topics[index % 6] })));
    await new Promise(resolve => setTimeout(resolve, this.delayMs));
    if (system.startsWith("You are a marketing researcher")) return f.market;
    if (system.startsWith("You are a local culture advisor")) return f.culture;
    if (system.startsWith("You are a copywriter")) return JSON.stringify(postAt(0));
    if (system.startsWith("You are an audience strategist")) return JSON.stringify(f.personas);
    if (system.startsWith("You are a cultural auditor")) {
      const data = input();
      const reviews = (data.reviews ?? []) as { status: string; persona: string }[];
      return JSON.stringify({ findings: [], consistency: reviews.filter(review => review.status === "complete").map(review => ({ persona: review.persona, consistent: true, reason: f.consistency })) });
    }
    if (system.startsWith("You are a persona reviewer")) {
      const data = input(); const draft = data.draft as PostContent; const persona = data.persona as { name: string };
      const version = Math.max(0, Math.min(2, f.titles.indexOf(draft.headline)));
      const index = f.personas.findIndex(item => item.name === persona.name) === 1 ? 1 : 0;
      return JSON.stringify({ approve: version === 2 || version === 1 && index === 0, opinion: f.opinions[version]![index], scores: { clarity: [3, 4, 4][version], relevance: index ? [2, 3, 4][version] : [3, 4, 4][version], trust: [4, 3, 4][version] } });
    }
    if (system.startsWith("You are a combination editor")) {
      const previous = input().previousDraft as PostContent | undefined;
      const version = previous ? Math.min(3, f.titles.indexOf(previous.headline) + 1) : 0;
      return JSON.stringify({ content: postAt(version), rationale: f.rationales[version] });
    }
    throw new Error("Unknown demo model operation");
  }
}

export const demoImages: ImageProvider = { generate: async () => ({ mime: "image/svg+xml", data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 768 768"><rect width="768" height="768" fill="#f7f6f1"/><path d="M0 570L768 250v518H0z" fill="#265d48"/><circle cx="400" cy="370" r="205" fill="#e2edb1"/><circle cx="400" cy="370" r="150" fill="#fffefa"/><ellipse cx="400" cy="350" rx="112" ry="72" fill="#523b26"/><ellipse cx="400" cy="350" rx="84" ry="49" fill="#b28554"/><path d="M495 395c100 0 110-120 20-100" fill="none" stroke="#fffefa" stroke-width="24"/><path d="M350 215c-40-60 45-50 10-100M420 210c-40-60 45-50 10-100" fill="none" stroke="#e95129" stroke-width="10"/><rect x="80" y="570" width="135" height="18" fill="#e2edb1"/><rect x="80" y="606" width="90" height="5" fill="#e2edb1"/></svg>') }) };
