import type { ApprovalStatus, EntryPatch, NewEntryInput, Strategy } from "@aou/shared";
import { isUuid, ownedBusiness } from "../../core/access.js";
import { aiOperation, AppError } from "../../core/errors.js";
import { withBusiness } from "../../lib/usage-context.js";
import { addDays, generateCalendar, generateStrategy } from "./ai/generate.js";
import type { LLMProvider } from "../../providers/llm.js";
import { businessLanguage, withOutputLanguage } from "../../providers/language.js";
import type { PlanningRepository } from "./planning.repository.js";
import type { EvidenceCollector } from "../posts/ai/generation/evidence.js";
import { researchBrand } from "../intelligence/research.js";

const validateDate = (date: string) => { try { addDays(date, 0); } catch { throw new AppError(400, "invalid_input"); } };
/**
 * What the business's recorded results say, one line per post, so the calendar's weekly pace
 * follows what actually worked. Empty for a business that has not recorded results yet.
 */
async function resultEvidence(repository: PlanningRepository, businessId: string): Promise<string> {
  const top = await repository.topPosts(businessId, 8);
  return top.map(({ post, metrics }) => {
    const day = post.publishedAt?.slice(0, 10) ?? "undated";
    const notes = metrics.notes ? ` - ${metrics.notes}` : "";
    return `${day} ${post.channel ?? "post"}: "${post.content?.headline ?? post.request}" - reach ${metrics.reach}, likes ${metrics.likes}, comments ${metrics.comments}, shares ${metrics.shares}${notes}`;
  }).join("\n");
}

export function createPlanningService(repository: PlanningRepository, llm: LLMProvider, collector?: EvidenceCollector) {
  return {
    async makeStrategy(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const profile = await repository.getProfile(businessId);
      if (!profile) throw new AppError(409, "interview_required");
      if ((await repository.getStrategy(businessId))?.status === "approved") throw new AppError(409, "strategy_approved");
      return withBusiness(businessId, () => aiOperation(async () => {
        const model = withOutputLanguage(llm, businessLanguage(business));
        const research = await researchBrand(model, business, profile, collector);
        const strategy = { ...await generateStrategy(model, business, profile, research), research };
        await repository.saveStrategy(businessId, strategy, "draft");
        return { strategy, status: "draft" };
      }));
    },
    async strategy(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      const strategy = await repository.getStrategy(businessId);
      if (!strategy) throw new AppError(404, "no_strategy");
      return strategy;
    },
    /** The owner rewriting the strategy the AI proposed, before the calendar is planned from it. */
    async updateStrategy(ownerId: string, businessId: string, strategy: Strategy) {
      await ownedBusiness(repository, ownerId, businessId);
      const current = await repository.getStrategy(businessId);
      if (!current) throw new AppError(404, "no_strategy");
      if (current.status === "approved") throw new AppError(409, "strategy_approved");
      await repository.saveStrategy(businessId, { ...strategy, research: current.strategy.research }, "draft");
      return { strategy, status: "draft" as const };
    },
    async approveStrategy(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      const current = await repository.getStrategy(businessId);
      if (!current) throw new AppError(404, "no_strategy");
      await repository.saveStrategy(businessId, current.strategy, "approved");
      return { strategy: current.strategy, status: "approved" };
    },
    async makeCalendar(ownerId: string, businessId: string, options: { startDate: string; weeks: number }) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      validateDate(options.startDate);
      const strategy = await repository.getStrategy(businessId);
      if (strategy?.status !== "approved") throw new AppError(409, "strategy_not_approved");
      if ((await repository.listCalendar(businessId)).some((e) => e.status === "approved")) throw new AppError(409, "calendar_approved");
      const results = await resultEvidence(repository, businessId);
      const profile = strategy.strategy.research ? null : await repository.getProfile(businessId);
      if (!strategy.strategy.research && !profile) throw new AppError(409, "interview_required");
      return withBusiness(businessId, () => aiOperation(async () => {
        const model = withOutputLanguage(llm, businessLanguage(business));
        let researched = strategy.strategy;
        if (!researched.research) {
          researched = { ...researched, research: await researchBrand(model, business, profile!, collector) };
          await repository.saveStrategy(businessId, researched, "approved");
        }
        return repository.replaceCalendar(businessId, await generateCalendar(model, business, researched, options.startDate, options.weeks, results));
      }));
    },
    async calendar(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      return repository.listCalendar(businessId);
    },
    async editEntry(ownerId: string, entryId: string, patch: EntryPatch) {
      const entry = isUuid(entryId) ? await repository.getEntry(entryId) : null;
      if (!entry) throw new AppError(404, "not_found");
      await ownedBusiness(repository, ownerId, entry.businessId);
      const strategy = await repository.getStrategy(entry.businessId);
      if (patch.date) validateDate(patch.date);
      if (patch.channel && !strategy?.strategy.channels.includes(patch.channel)) throw new AppError(400, "unknown_channel");
      if (patch.pillar && !strategy?.strategy.pillars.some((p) => p.name === patch.pillar)) throw new AppError(400, "unknown_pillar");
      return repository.updateEntry(entryId, patch);
    },
    /** One entry the owner adds by hand, usually from a day in the calendar. */
    async addEntry(ownerId: string, businessId: string, input: NewEntryInput) {
      await ownedBusiness(repository, ownerId, businessId);
      const strategy = await repository.getStrategy(businessId);
      if (!strategy) throw new AppError(409, "strategy_required");
      validateDate(input.date);
      if (!strategy.strategy.channels.includes(input.channel)) throw new AppError(400, "unknown_channel");
      if (!strategy.strategy.pillars.some((p) => p.name === input.pillar)) throw new AppError(400, "unknown_pillar");
      const existing = await repository.listCalendar(businessId);
      // An entry added to an approved calendar is approved with it, so the calendar keeps one state.
      const status: ApprovalStatus = existing.length > 0 && existing.every((e) => e.status === "approved") ? "approved" : "draft";
      return repository.createEntry(businessId, input, status);
    },
    async deleteEntry(ownerId: string, entryId: string) {
      const entry = isUuid(entryId) ? await repository.getEntry(entryId) : null;
      if (!entry) throw new AppError(404, "not_found");
      await ownedBusiness(repository, ownerId, entry.businessId);
      await repository.deleteEntry(entryId);
      return { deleted: true };
    },
    async approveCalendar(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      const approved = await repository.approveCalendar(businessId);
      if (!approved) throw new AppError(409, "nothing_to_approve");
      return { approved };
    },
  };
}
export type PlanningService = ReturnType<typeof createPlanningService>;
