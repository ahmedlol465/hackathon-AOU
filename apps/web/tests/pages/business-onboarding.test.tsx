// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Business } from "../../src/features/business/Business";
import { BusinessList } from "../../src/features/business/BusinessList";
import { GraphView } from "../../src/features/business/GraphView";
import { businessApi } from "../../src/features/business/business.api";
import { business, data, graph, profile } from "../support/fixtures";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("business list (onboarding entry)", () => {
  it("explains the empty state and registers the first business with the sign-up form answers", async () => {
    const created = vi.spyOn(businessApi, "createBusiness").mockResolvedValue({ ...business, id: "biz-9" });
    const onCreated = vi.fn();
    render(<BusinessList businesses={[]} onOpen={vi.fn()} onCreated={onCreated} />);

    expect(screen.getByText("No business yet")).toBeInTheDocument();
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Business name"), "Cafe Luna");
    await u.type(screen.getByLabelText("Industry"), "coffee");
    await u.selectOptions(screen.getByLabelText("Country"), "EG");
    await u.type(screen.getByLabelText(/What do you sell/), "specialty coffee");
    await u.type(screen.getByLabelText("Business description"), "Specialty coffee and pastries for local students.");
    await u.click(screen.getByRole("button", { name: "Register business" }));

    expect(created).toHaveBeenCalledWith({
      name: "Cafe Luna", industry: "coffee", country: "EG", description: "Specialty coffee and pastries for local students.",
      intake: { offerings: "specialty coffee", language: "en" },
    });
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "biz-9" }));
  });

  it("lists existing businesses and opens the chosen one", async () => {
    const onOpen = vi.fn();
    render(<BusinessList businesses={[business, { ...business, id: "biz-2", name: "Roastery", industry: "retail" }]} onOpen={onOpen} onCreated={vi.fn()} />);
    expect(screen.getByText("Roastery")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Cafe Luna/ }));
    expect(onOpen).toHaveBeenCalledWith(business);
  });

  it("shows the server error instead of silently failing", async () => {
    vi.spyOn(businessApi, "createBusiness").mockRejectedValue(new Error("offline"));
    render(<BusinessList businesses={null} onOpen={vi.fn()} onCreated={vi.fn()} />);
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText("Business name"), "Cafe");
    await u.type(screen.getByLabelText("Industry"), "coffee");
    await u.selectOptions(screen.getByLabelText("Country"), "EG");
    await u.type(screen.getByLabelText("Business description"), "Coffee and pastries for the neighbourhood.");
    await u.click(screen.getByRole("button", { name: "Register business" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Network error. Is the API running?");
  });
});

describe("business onboarding page", () => {
  const page = (over = {}) => {
    const refresh = vi.fn(async () => undefined);
    const go = vi.fn();
    render(<Business business={business} d={data(over)} refresh={refresh} go={go} />);
    return { refresh, go };
  };

  it("loads before deciding which step is active", () => {
    render(<Business business={business} d={data({ loaded: false })} refresh={vi.fn()} go={vi.fn()} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("runs the interview, shows the finished profile and moves on to the experience", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "What do you sell?" });
    const answer = vi.spyOn(businessApi, "answer").mockResolvedValue({ done: true, profile });
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    const { go, refresh } = page({ profile: null, strategy: null, calendar: [] });

    expect(screen.getByRole("heading", { name: "Business Onboarding" })).toBeInTheDocument();
    expect(await screen.findByText("What do you sell?")).toBeInTheDocument();
    expect(screen.getByText("Sanad")).toBeInTheDocument();
    expect(screen.getByText("Sanad interviews you, then builds your brand profile.")).toBeInTheDocument();
    expect(document.querySelector('.onboard-art img[src="/sanad-avatar.svg"]')).toHaveAttribute("width", "62");
    expect(document.querySelector('.onboard-art img[src="/sanad-avatar.svg"]')).toHaveAttribute("aria-label", "Sanad");
    expect(document.querySelector('.card-head img[src="/sanad-avatar.svg"]')).toBeNull();

    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Your answer"), "specialty coffee and pastries");
    await u.click(screen.getByRole("button", { name: "Send" }));

    expect(answer).toHaveBeenCalledWith("s1", "specialty coffee and pastries");
    expect(await screen.findByTestId("profile", undefined, { timeout: 4000 })).toHaveTextContent("Cozy neighbourhood cafe");
    expect(refresh).toHaveBeenCalled();
    await u.click(screen.getByRole("button", { name: "Create my experience" }));
    expect(go).toHaveBeenCalledWith("creating");
  });

  it("shows the Arabic interviewer name when the business language is Arabic", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "ما الذي تبيعه؟" });
    render(<Business business={{ ...business, intake: { language: "ar" } }} d={data({ profile: null, strategy: null, calendar: [] })} refresh={vi.fn()} go={vi.fn()} />);

    expect(await screen.findByText("ما الذي تبيعه؟")).toBeInTheDocument();
    expect(screen.getByText("سند")).toBeInTheDocument();
    expect(screen.getByText("سند يسألك، وبعدها يبني بروفايل البراند بتاعك.")).toBeInTheDocument();
    expect(screen.queryByText("Sanad")).not.toBeInTheDocument();
    expect(document.querySelector('.onboard-art img[src="/sanad-avatar.svg"]')).toHaveAttribute("width", "62");
    expect(document.querySelector('.onboard-art img[src="/sanad-avatar.svg"]')).toHaveAttribute("aria-label", "سند");
    expect(document.querySelector('.card-head img[src="/sanad-avatar.svg"]')).toBeNull();
  });

  it("says the interview finished, then shows the profile with a notice when the scripted questions ran", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "What do you sell?", source: "scripted" });
    vi.spyOn(businessApi, "answer").mockResolvedValue({ done: true, profile, source: "scripted" });
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    page({ profile: null, strategy: null, calendar: [] });

    const u = userEvent.setup();
    await u.type(await screen.findByLabelText("Your answer"), "specialty coffee");
    await u.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Saving what you told the AI")).toBeInTheDocument();
    expect(await screen.findByText(/Interview complete/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText(/guided questions ran instead/)).toBeInTheDocument();
  });

  it("announces completion by focusing a live heading, not only with a toast", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "What do you sell?" });
    vi.spyOn(businessApi, "answer").mockResolvedValue({ done: true, profile });
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    page({ profile: null, strategy: null, calendar: [] });

    const u = userEvent.setup();
    await u.type(await screen.findByLabelText("Your answer"), "specialty coffee");
    await u.click(screen.getByRole("button", { name: "Send" }));

    const heading = await screen.findByRole("heading", { name: "Interview complete" }, { timeout: 4000 });
    expect(heading).toHaveFocus();
    expect(heading.closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
  });

  it("keeps the saved profile when the workspace refresh fails, and retries without resending the answer", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "What do you sell?" });
    const answer = vi.spyOn(businessApi, "answer").mockResolvedValue({ done: true, profile });
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    const refresh = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const go = vi.fn();
    render(<Business business={business} d={data({ profile: null, strategy: null, calendar: [] })} refresh={refresh} go={go} />);

    const u = userEvent.setup();
    await u.type(await screen.findByLabelText("Your answer"), "specialty coffee");
    await u.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("workspace could not refresh");
    expect(screen.getByTestId("profile")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Create my experience" }));
    await waitFor(() => expect(go).toHaveBeenCalledWith("creating"));
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("submits one answer when the send button is clicked twice before the request returns", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "What do you sell?" });
    let finish!: (value: { done: false; question: string }) => void;
    const answer = vi.spyOn(businessApi, "answer").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    page({ profile: null, strategy: null, calendar: [] });

    await screen.findByText("What do you sell?");
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "specialty coffee" } });
    const form = screen.getByLabelText("Your answer").closest("form")!;
    // Two submits inside one batch, the way a double Enter or a repeated programmatic submit
    // arrives: React has not disabled the button yet, so both would carry the same answer.
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form); });

    expect(answer).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("specialty coffee")).toHaveLength(1);
    expect(screen.getByLabelText("Your answer")).toHaveValue("");
    await act(async () => finish({ done: false, question: "And the tone?" }));
    expect(await screen.findByText("And the tone?")).toBeInTheDocument();
  });

  it("keeps the interview going when the profile is not finished yet", async () => {
    vi.spyOn(businessApi, "startInterview").mockResolvedValue({ sessionId: "s1", question: "Who buys from you?" });
    vi.spyOn(businessApi, "answer").mockResolvedValue({ done: false, question: "What tone fits your brand?" });
    page({ profile: null, strategy: null, calendar: [] });

    const u = userEvent.setup();
    await u.type(await screen.findByLabelText("Your answer"), "students");
    await u.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("What tone fits your brand?")).toBeInTheDocument();
    expect(screen.getByText("1 answered")).toBeInTheDocument();
  });

  it("edits the brand profile before the experience is created", async () => {
    vi.spyOn(businessApi, "profile").mockResolvedValue(profile);
    const update = vi.spyOn(businessApi, "updateProfile").mockResolvedValue({ ...profile, audience: "students in Cairo" });
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    page();

    const u = userEvent.setup();
    await screen.findByTestId("profile");
    await u.click(screen.getByRole("button", { name: "Edit" }));
    const audience = screen.getByLabelText("Audience");
    await u.clear(audience);
    await u.type(audience, "students in Cairo");
    await u.click(screen.getByRole("button", { name: "Save profile" }));

    expect(update).toHaveBeenCalledWith("biz-1", expect.objectContaining({ audience: "students in Cairo" }));
  });

  it("offers a retry when the saved profile cannot be read, instead of starting a second interview", async () => {
    const start = vi.spyOn(businessApi, "startInterview");
    const load = vi.spyOn(businessApi, "profile").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(profile);
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    page();

    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
    expect(start).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry loading" }));
    expect(await screen.findByTestId("profile")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
    expect(start).not.toHaveBeenCalled();
  });

  it("shows the profile and what the AI knows once onboarding is done", async () => {
    vi.spyOn(businessApi, "profile").mockResolvedValue(profile);
    vi.spyOn(businessApi, "graph").mockResolvedValue(graph);
    page();
    expect(await screen.findByTestId("profile")).toHaveTextContent("Students and remote workers");
    expect(await screen.findByText("What the AI knows")).toBeInTheDocument();
    expect(screen.getByText("3 facts, 2 links")).toBeInTheDocument();
    expect(screen.getByText("Sells")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Knowledge graph of your business" })).toBeInTheDocument();
  });
});

describe("knowledge graph view", () => {
  it("renders nothing when the graph cannot be loaded", async () => {
    vi.spyOn(businessApi, "graph").mockRejectedValue(new Error("offline"));
    const { container } = render(<GraphView businessId="biz-1" version={profile} />);
    await waitFor(() => expect(businessApi.graph).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
