import type { Business, BusinessGraph, BusinessRegistrationInput, BrandProfile, InterviewQuestion, InterviewResult } from "@aou/shared";
import { json } from "../../shared/api/http";

export const businessApi = {
  listBusinesses: () => json<Business[]>("GET", "/businesses"),
  createBusiness: (b: BusinessRegistrationInput) => json<Business>("POST", "/businesses", b),
  graph: (id: string) => json<BusinessGraph>("GET", `/businesses/${id}/graph`),
  startInterview: (bid: string) => json<{ sessionId: string; question: string; source?: "model" | "scripted" }>("POST", `/businesses/${bid}/interview`),
  answer: (sid: string, answer: string) =>
    json<InterviewQuestion | InterviewResult>("POST", `/interviews/${sid}/answer`, { answer }),
  profile: (bid: string) => json<BrandProfile>("GET", `/businesses/${bid}/profile`),
  updateProfile: (bid: string, profile: BrandProfile) => json<BrandProfile>("PUT", `/businesses/${bid}/profile`, profile),
};
