import type { BusinessRegistrationInput, BrandProfileEdit } from "@aou/shared";
import { isUuid, ownedBusiness } from "../../core/access.js";
import { AppError } from "../../core/errors.js";
import { withBusiness } from "../../lib/usage-context.js";
import type { LLMProvider } from "../../providers/llm.js";
import { businessLanguage, withOutputLanguage } from "../../providers/language.js";
import { advanceInterview } from "./ai/interview-runner.js";
import { buildGraph } from "./knowledge-graph.js";
import type { BusinessRepository } from "./business.repository.js";

export function createBusinessService(repository: BusinessRepository, llm: LLMProvider) {
  return {
    create: (ownerId: string, data: BusinessRegistrationInput) => repository.createBusiness(ownerId, data),
    list: (ownerId: string) => repository.listBusinesses(ownerId),
    async startInterview(ownerId: string, businessId: string) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const model = withOutputLanguage(llm, businessLanguage(business));
      return withBusiness(businessId, async () => {
        const out = await advanceInterview(model, business, []);
        const session = await repository.createSession(businessId, [out.question!]);
        return { sessionId: session.id, question: out.question!.content, mode: out.mode };
      });
    },
    async answer(ownerId: string, sessionId: string, answer: string) {
      const session = isUuid(sessionId) ? await repository.getSession(sessionId) : null;
      if (!session) throw new AppError(404, "not_found");
      const business = await ownedBusiness(repository, ownerId, session.businessId);
      const model = withOutputLanguage(llm, businessLanguage(business));
      if (session.status === "done") throw new AppError(409, "interview_done");
      const transcript = [...session.transcript, { role: "user" as const, content: answer }];
      return withBusiness(business.id, async () => {
        const out = await advanceInterview(model, business, transcript);
        if (out.profile) {
          await repository.saveProfile(business.id, out.profile);
          await repository.saveGraph(business.id, buildGraph(business, out.profile));
          await repository.saveSession(sessionId, transcript, "done");
          return { done: true as const, profile: out.profile, mode: out.mode };
        }
        transcript.push(out.question!);
        await repository.saveSession(sessionId, transcript, "active");
        return { done: false as const, question: out.question!.content, mode: out.mode };
      });
    },
    async profile(ownerId: string, businessId: string) {
      await ownedBusiness(repository, ownerId, businessId);
      const profile = await repository.getProfile(businessId);
      if (!profile) throw new AppError(404, "no_profile");
      return profile;
    },
    async editProfile(ownerId: string, businessId: string, data: BrandProfileEdit) {
      const business = await ownedBusiness(repository, ownerId, businessId);
      const previous = await repository.getProfile(businessId);
      if (!previous) throw new AppError(404, "no_profile");
      if (await repository.getStrategy(businessId)) throw new AppError(409, "profile_locked");
      const profile = { ...data, ...(previous.source ? { source: previous.source } : {}), editedByOwner: true };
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
