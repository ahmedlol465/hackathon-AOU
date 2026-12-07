import type { Business, BusinessGraph, BusinessInput, BrandProfile } from "@aou/shared";
import { json } from "../../shared/api/http";

export const businessApi = {
  listBusinesses: () => json<Business[]>("GET", "/businesses"),
  createBusiness: (b: BusinessInput) => json<Business>("POST", "/businesses", b),
  graph: (id: string) => json<BusinessGraph>("GET", `/businesses/${id}/graph`),
  startInterview: (bid: string) => json<{ sessionId: string; question: string }>("POST", `/businesses/${bid}/interview`),
  answer: (sid: string, answer: string) =>
    json<{ done: false; question: string } | { done: true; profile: BrandProfile }>("POST", `/interviews/${sid}/answer`, { answer }),
  profile: (bid: string) => json<BrandProfile>("GET", `/businesses/${bid}/profile`),
};
