import type { BrandProfile, BusinessRegistrationInput } from "@aou/shared";
import { isUuid, ownedBusiness } from "../../core/access.js";
import { aiOperation, AppError } from "../../core/errors.js";
import { withBusiness } from "../../lib/usage-context.js";
import type { LLMProvider } from "../../providers/llm.js";
import { businessLanguage, withOutputLanguage } from "../../providers/language.js";
import { buildInterviewGraph, nextScriptedQuestion, profileFromAnswers, scriptedField, scriptedQuestions } from "./ai/interview.js";
import { buildGraph } from "./knowledge-graph.js";
import type { BusinessRepository } from "./business.repository.js";

export function createBusinessService(repository: BusinessRepository, llm: LLMProvider) {
  return {
    create: (ownerId: string, data: BusinessRegistrationInput) => repository.createBusiness(ownerId, data),
    list: (ownerId: string) => repository.listBusinesses(ownerId),
    async startInterview(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const interview = buildInterviewGraph(withOutputLanguage(llm, businessLanguage(business)));
      try {
        return await withBusiness(businessId, () => aiOperation(async () => {
          const out = await interview.invoke({ business, transcript: [], nextQuestion: null, nextField: null, profile: null });
          const session = await repository.createSession(businessId, [{ role: "assistant", content: out.nextQuestion!, ...(out.nextField ? { field: out.nextField } : {}) }]);
          return { sessionId: session.id, question: out.nextQuestion!, source: "model" as const };
        }));
      } catch {
        // The model is unavailable or out of quota: the scripted interview takes over, so the
        // owner is never stuck on a question that will not arrive.
        const question = scriptedQuestions(businessLanguage(business))[0];
        const session = await repository.createSession(businessId, [{ role: "assistant", content: question }]);
        return { sessionId: session.id, question, source: "scripted" as const };
      }
    },
    async answer(ownerId: string, sessionId: string, answer: string) {
      const session = isUuid(sessionId) ? await repository.getSession(sessionId) : null;
      if (!session) throw new AppError(404, "not_found");
      const business = await ownedBusiness(repository, ownerId, session.businessId);
      if (session.status === "done") throw new AppError(409, "interview_done");
      const interview = buildInterviewGraph(withOutputLanguage(llm, businessLanguage(business)));
      const transcript = [...session.transcript, { role: "user" as const, content: answer }];
      try {
        return await aiOperation(async () => {
          const out = await interview.invoke({ business, transcript, nextQuestion: null, nextField: null, profile: null });
          if (out.profile) {
            await repository.saveProfile(business.id, out.profile);
            await repository.saveGraph(business.id, buildGraph(business, out.profile));
            await repository.saveSession(sessionId, transcript, "done");
            return { done: true as const, profile: out.profile, source: "model" as const };
          }
          transcript.push({ role: "assistant", content: out.nextQuestion!, ...(out.nextField ? { field: out.nextField } : {}) });
          await repository.saveSession(sessionId, transcript, "active");
          return { done: false as const, question: out.nextQuestion, source: "model" as const };
        });
      } catch {
        // Same fallback as above, and the profile is built from what the owner actually said.
        const question = nextScriptedQuestion(transcript, businessLanguage(business), business);
        if (question) {
          transcript.push({ role: "assistant", content: question, field: scriptedField(question, businessLanguage(business)) ?? undefined });
          await repository.saveSession(sessionId, transcript, "active");
          return { done: false as const, question, source: "scripted" as const };
        }
        const profile = profileFromAnswers(business, transcript, businessLanguage(business));
        await repository.saveProfile(business.id, profile);
        await repository.saveGraph(business.id, buildGraph(business, profile));
        await repository.saveSession(sessionId, transcript, "done");
        return { done: true as const, profile, source: "scripted" as const };
      }
    },
    async profile(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      const profile = await repository.getProfile(businessId);
      if (!profile) throw new AppError(404, "no_profile");
      return profile;
    },
    /** The owner correcting what the interview produced, before the strategy is built from it. */
    /** The owner's own switch: nothing publishes without approval until this is on. */
    async setAutoPublish(ownerId: string, businessId: string, enabled: boolean) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const saved = await repository.setAutoPublish(business.id, enabled);
      if (!saved) throw new AppError(404, "not_found");
      return { autoPublish: saved.autoPublish };
    },
    /** The workspace country the plan and its language follow; the owner sets it. */
    async setCountry(ownerId: string, businessId: string, country: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const saved = await repository.setCountry(business.id, country);
      if (!saved) throw new AppError(404, "not_found");
      return { country: saved.country };
    },
    async updateProfile(ownerId: string, businessId: string, profile: BrandProfile) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      if ((await repository.getStrategy(businessId))?.status === "approved") throw new AppError(409, "strategy_approved");
      await repository.saveProfile(businessId, profile);
      await repository.saveGraph(businessId, buildGraph(business, profile));
      return profile;
    },
    async graph(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      let graph = await repository.getGraph(businessId);
      if (!graph) {
        const profile = await repository.getProfile(businessId);
        if (!profile) throw new AppError(404, "no_graph");
        graph = buildGraph(business, profile);
        await repository.saveGraph(businessId, graph);
      }
      return graph;
    },
  };
}
export type BusinessService = ReturnType<typeof createBusinessService>;
