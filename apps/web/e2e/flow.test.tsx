import { setLocale } from "../src/shared/i18n";
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { transferableAbortController } from "node:util";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../api/src/app.js";
import { MockImageProvider } from "../../api/src/providers/images.js";
import { MockProvider, type LlmMessage } from "../../api/src/providers/llm.js";
import { makePostHandler } from "../../api/src/modules/posts/ai/handler.js";
import { MemoryStore } from "../../api/src/storage/index.js";
import { App } from "../src/app/App";
import { postReply } from "../../api/tests/support/post-replies.js";

const profile = { summary: "Cozy cafe", audience: "Students", tone: ["warm"], valueProps: ["Fresh"], competitors: [], goals: ["Grow"], colors: ["#7b4a2d"] };
const strategy = { positioning: "Cozy spot", pillars: [{ name: "Beans", description: "d" }], channels: ["instagram"], postsPerWeek: 2, kpis: ["reach"] };
const entries = [{ day: 0, channel: "instagram", pillar: "Beans", topic: "Meet the roaster" }, { day: 3, channel: "instagram", pillar: "Beans", topic: "Latte art" }];
const post = { headline: "Warm winter", body: "Come in.", hashtags: ["#cozy"], imagePrompt: "latte" };
let n = 0;
const llm = new MockProvider((m: LlmMessage[]) => {
  const s = m[0]?.content ?? "";
  if (s.startsWith("Return ONLY a JSON object")) return JSON.stringify(profile);
  if (s.startsWith("You are a marketing strategist")) return JSON.stringify(strategy);
  if (s.startsWith("You plan a social")) return JSON.stringify(entries);
  if (s.startsWith("You are a marketing researcher")) return "- hook";
  if (s.startsWith("You are a local culture advisor")) return "- cozy vibes fit";
  if (s.startsWith("You are a copywriter")) return JSON.stringify(post);
  if (s.startsWith("You are an audience strategist") || s.startsWith("You are a persona reviewer") || s.startsWith("You are a combination editor") || s.startsWith("You are a cultural auditor")) return postReply(m, post);
  if (s.startsWith("You are a strict marketing editor")) return JSON.stringify({ conflict: false, issue: "" });
  const asked = ++n;
  const fields = ["tone", "competitors", "goals", "colors"];
  return JSON.stringify(asked > 3 ? { done: true, field: "none", anchor: "", question: "" } : { done: false, field: fields[asked - 1]!, anchor: "", question: `Question ${asked}?` });
});

let server: Server;
const realFetch = globalThis.fetch;
beforeAll(async () => { setLocale("en");
  const store = new MemoryStore();
  const handler = makePostHandler(store, llm);
  const app = createApp({ store, config: { port: 0, jwtSecret: "test-secret-test-secret" }, llm, queue: { enqueue: async (id) => { setTimeout(() => void handler(id), 50); } }, images: new MockImageProvider() });
  server = await new Promise<Server>((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // jsdom's AbortSignal and Node fetch belong to different realms. Bridge cancellation rather than dropping it.
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const signal = init?.signal;
    const controller = signal ? transferableAbortController() : null;
    const abort = () => controller?.abort(signal?.reason);
    if (signal?.aborted) abort(); else signal?.addEventListener("abort", abort, { once: true });
    return realFetch(`${base}${String(url).replace(/^\/api/, "")}`, { ...init, signal: controller?.signal }).finally(() => signal?.removeEventListener("abort", abort));
  });
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => undefined;
});
afterAll(() => { server.close(); vi.unstubAllGlobals(); });
afterEach(cleanup);

describe("web app, end to end against the real API", () => {
  it("register -> business -> interview -> strategy -> calendar -> post -> image", async () => {
    const u = userEvent.setup();
    window.history.replaceState({}, "", "/login"); // the front page is public now; signing in has its own address
    render(<App />);

    // bad login shows a readable error
    await u.type(screen.getByLabelText("Email"), "nobody@x.com");
    await u.type(screen.getByLabelText("Password"), "password123");
    await u.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong email or password");

    await u.click(screen.getByRole("button", { name: /Create an account/ }));
    await u.type(screen.getByLabelText("Your name"), "Ann");
    await u.click(screen.getByRole("button", { name: "Create account" }));

    await u.type(await screen.findByLabelText("Business name"), "Cafe Luna");
    await u.type(screen.getByLabelText("Industry"), "coffee");
    await u.selectOptions(screen.getByLabelText("Country"), "EG");
    await u.type(screen.getByLabelText("Business description"), "A cozy cafe serving students and local families.");
    await u.click(screen.getByRole("button", { name: "Register business" }));

    // interview: 6 answers
    for (let i = 1; i <= 3; i++) {
      await screen.findByText(`Question ${i}?`);
      await u.type(screen.getByLabelText("Your answer"), `answer ${i}`);
      await u.click(screen.getByRole("button", { name: "Send" }));
    }
    expect(await within(await screen.findByTestId("profile", {}, { timeout: 4000 })).findByText("Cozy cafe")).toBeInTheDocument();
    expect(await screen.findByText("What the AI knows")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Create my experience" }));

    // the creating screen generates the strategy, then the plan page appears; approving plans the calendar
    expect(await screen.findByTestId("strategy", {}, { timeout: 8000 })).toHaveTextContent("Cozy spot");
    await u.click(screen.getByRole("button", { name: "Approve strategy" }));

    expect((await screen.findAllByText("Meet the roaster", {}, { timeout: 8000 })).length).toBeGreaterThan(0);
    // editing lives in the day drawer now: click the day, change the topic there
    const dayCell = Array.from(document.querySelectorAll<HTMLElement>(".day.selectable")).find((el) => el.textContent?.includes("Meet the roaster"))!;
    await u.click(dayCell);
    const topic = screen.getByLabelText("Topic");
    await u.clear(topic);
    await u.type(topic, "Meet our head roaster");
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findAllByText("Meet our head roaster")).length).toBeGreaterThan(0);
    await u.click(screen.getByRole("button", { name: "Close day" }));
    await u.click(screen.getByRole("button", { name: "Approve calendar" }));

    expect(await screen.findByText("From your calendar")).toBeInTheDocument();
    await u.type(await screen.findByLabelText("Content brief"), "Announce the winter menu");
    await u.selectOptions(screen.getByLabelText("Target platform"), "instagram");
    await u.click(screen.getByRole("button", { name: "Generate content" }));
    expect(await screen.findByTestId("generation-workspace")).toBeInTheDocument();
    let card = await screen.findByTestId("post", {}, { timeout: 8000 });
    expect((await within(card).findAllByText("Warm winter", {}, { timeout: 8000 })).length).toBeGreaterThan(0);
    expect(within(card).getByText("Ready for review")).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: "Generation history" }));
    expect(await screen.findByText((_, element) => element?.tagName === "SUMMARY" && /Attempt 1.*completed/.test(element.textContent ?? ""))).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: "Human review" }));
    await u.click(screen.getByRole("button", { name: "Regenerate" }));
    await u.type(screen.getByLabelText("Regeneration feedback"), "Make the benefit more specific");
    await u.click(screen.getByRole("button", { name: "Regenerate with feedback" }));
    await waitFor(() => expect(screen.getByLabelText("Generation attempt").querySelectorAll("option")).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId("post")).toHaveTextContent("Ready for review"), { timeout: 8000 });
    card = screen.getByTestId("post");
    await u.click(screen.getByRole("tab", { name: "Generation history" }));
    expect(await screen.findByText((_, element) => element?.tagName === "SUMMARY" && /Attempt 2.*completed/.test(element.textContent ?? ""))).toBeInTheDocument();
    expect(screen.getByText("Make the benefit more specific")).toBeInTheDocument();
    await u.click(screen.getByRole("tab", { name: "Human review" }));
    card = screen.getByTestId("post");
    await u.click(within(card).getByRole("button", { name: "Generate image" }));
    expect((await within(card).findAllByAltText("Generated marketing visual")).length).toBeGreaterThan(0);
    await u.click(within(card).getByRole("button", { name: "Approve image" }));
    await waitFor(() => expect(within(card).getByText("approved")).toBeInTheDocument());
    await u.click(within(card).getByRole("button", { name: "Approve post" }));
    await waitFor(() => expect(within(card).getByText("Approved")).toBeInTheDocument());

    // publish (manual mode), then record results. Query fresh each step: the publish
    // refresh can replace the card node, so a held reference goes stale.
    await u.click(within(card).getByRole("button", { name: "Publish" }));
    expect((await screen.findAllByText("Published")).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByLabelText("Reach")).toBeInTheDocument());
    await u.type(screen.getByLabelText("Reach"), "1200");
    await u.type(screen.getByLabelText("Likes"), "80");
    await u.type(screen.getByLabelText("Notes"), "Reels outperformed");
    await u.click(screen.getByRole("button", { name: "Save results" }));
    expect(await screen.findByText("1,200")).toBeInTheDocument();
    expect(screen.getByText("Edit results")).toBeInTheDocument();

    // analytics shows the real numbers
    await u.click(screen.getByRole("button", { name: /Analytics/ }));
    expect(await screen.findByText("Top posts")).toBeInTheDocument();
    expect(await within(screen.getByRole("main")).findByText("Announce the winter menu")).toBeInTheDocument();
    expect(screen.getByText("1,200")).toBeInTheDocument();
    expect(screen.getByText("Posts measured")).toBeInTheDocument();
  }, 40_000);
});
