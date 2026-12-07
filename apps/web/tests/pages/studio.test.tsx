// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Studio } from "../../src/features/posts/Studio";
import { PostCard } from "../../src/features/posts/PostCard";
import { Review } from "../../src/features/posts/Review";
import { postsApi } from "../../src/features/posts/posts.api";
import { mediaApi } from "../../src/features/media/media.api";
import { publishingApi } from "../../src/features/publishing/publishing.api";
import { analyticsApi } from "../../src/features/analytics/analytics.api";
import { ApiError } from "../../src/shared/api/http";
import { business, data, draftStrategy, entry, image, metrics, post, run } from "../support/fixtures";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  // Every post card and the review page read images; default to none so each test opts in.
  vi.spyOn(mediaApi, "images").mockResolvedValue([]);
  vi.spyOn(mediaApi, "imageBlobUrl").mockResolvedValue("blob:img");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const studio = (over = {}) => {
  const refresh = vi.fn(async () => undefined);
  const go = vi.fn();
  render(<Studio business={business} d={data(over)} refresh={refresh} go={go} />);
  return { refresh, go };
};

describe("content studio page", () => {
  it("is locked until the strategy is approved", async () => {
    const { go } = studio({ strategy: draftStrategy });
    expect(screen.getByText("Content Studio is locked")).toBeInTheDocument();
    expect(screen.getByText("2. Create and approve your plan")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Go to Plan" }));
    expect(go).toHaveBeenCalledWith("plan");
  });

  it("drafts a post from a calendar idea in one click", async () => {
    const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post());
    const { refresh } = studio({ calendar: [entry({ topic: "Meet the roaster" })] });
    await userEvent.setup().click(screen.getByRole("button", { name: "Draft post: Meet the roaster" }));
    expect(request).toHaveBeenCalledWith("biz-1", "Meet the roaster (Beans)", { channel: "instagram" });
    expect(refresh).toHaveBeenCalled();
  });

  it("turns a chat request into a post now, on the chosen channel", async () => {
    const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post({ status: "queued" }));
    const { refresh } = studio();
    const u = userEvent.setup();

    await u.type(screen.getByLabelText("Post topic"), "Announce the winter menu");
    await u.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByText("Got it. Post now, or schedule it for later?")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Post now" }));
    await u.click(screen.getByRole("button", { name: "facebook" }));

    await waitFor(() => expect(request).toHaveBeenCalledWith("biz-1", "Announce the winter menu", { channel: "facebook", publishAt: undefined, evidence: [] }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByText(/Creating your facebook post/)).toBeInTheDocument();
  });

  it("asks for a date when the post is scheduled for later", async () => {
    vi.spyOn(postsApi, "requestPost").mockResolvedValue(post());
    studio();
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Post topic"), "Winter menu");
    await u.click(screen.getByRole("button", { name: "Send" }));
    await u.click(screen.getByRole("button", { name: "Schedule for later" }));
    expect(screen.getByLabelText("Publish date and time")).toBeInTheDocument();
    expect(screen.getByText("When should it go out?")).toBeInTheDocument();
  });

  it("collects optional audience evidence and removes it again", async () => {
    const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post());
    studio();
    const u = userEvent.setup();
    await u.click(screen.getByText(/Audience evidence/));
    await u.type(screen.getByLabelText("Evidence source URL"), "https://example.com/reviews");
    await u.type(screen.getByLabelText("Evidence observation date"), "2026-12-01");
    await u.type(screen.getByLabelText("Evidence observation"), "Several reviews ask about quiet seating for study.");
    await u.click(screen.getByRole("button", { name: "Add source" }));
    expect(screen.getByText(/Audience evidence \(optional, 1 sources\)/)).toBeInTheDocument();
    expect(screen.getByText(/Several reviews ask about quiet seating/)).toBeInTheDocument();

    await u.type(screen.getByLabelText("Post topic"), "Winter menu");
    await u.click(screen.getByRole("button", { name: "Send" }));
    await u.click(screen.getByRole("button", { name: "Post now" }));
    await u.click(screen.getByRole("button", { name: "instagram" }));
    await waitFor(() => expect(request.mock.calls[0]?.[2]?.evidence).toHaveLength(1));
  });

  it("shows a readable error when the request fails and keeps the chat usable", async () => {
    vi.spyOn(postsApi, "requestPost").mockRejectedValue(new ApiError(409, "strategy_not_approved"));
    studio();
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Post topic"), "Winter menu");
    await u.click(screen.getByRole("button", { name: "Send" }));
    await u.click(screen.getByRole("button", { name: "Post now" }));
    await u.click(screen.getByRole("button", { name: "instagram" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Approve the strategy first.");
    expect(screen.getByLabelText("Post topic")).toBeEnabled();
  });

  it("lists posts newest first and shows live progress for the newest one", () => {
    studio({ posts: [post({ id: "old", request: "first post", status: "approved" }), post({ id: "new", request: "second post", status: "writing" })] });
    const cards = screen.getAllByTestId("post");
    expect(within(cards[0]!).getByText("second post")).toBeInTheDocument();
    expect(screen.getByText(/The AI agents are working on this/)).toBeInTheDocument();
    expect(screen.getByText("Live progress")).toBeInTheDocument();
  });

  it("explains the empty studio", () => {
    studio({ posts: [], calendar: [] });
    expect(screen.getByText("No posts yet")).toBeInTheDocument();
  });
});

describe("post card", () => {
  const card = (over = {}) => {
    const onChange = vi.fn();
    const onReview = vi.fn();
    render(<PostCard post={post(over)} onChange={onChange} onReview={onReview} />);
    return { onChange, onReview };
  };

  it("approves and rejects a draft", async () => {
    const review = vi.spyOn(postsApi, "reviewPost").mockResolvedValue(post({ status: "approved" }));
    const { onChange, onReview } = card();
    const u = userEvent.setup();
    expect(screen.getByText("Ready for review")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Approve post" }));
    expect(review).toHaveBeenCalledWith("p1", "approve");
    await u.click(screen.getByRole("button", { name: "Reject" }));
    expect(review).toHaveBeenCalledWith("p1", "reject");
    await u.click(screen.getByRole("button", { name: "Review" }));
    expect(onReview).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalled();
  });

  it("retries a failed post and shows the failure reason", async () => {
    const retry = vi.spyOn(postsApi, "retryPost").mockResolvedValue(post({ status: "queued" }));
    card({ status: "failed", error: "The model did not answer", content: null });
    expect(screen.getByText("The model did not answer")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledWith("p1");
  });

  it("publishes an approved post and reports where it landed", async () => {
    const publish = vi.spyOn(publishingApi, "publishPost").mockResolvedValue(post({ status: "published" }));
    card({ status: "approved" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Publish" }));
    expect(publish).toHaveBeenCalledWith("p1");
  });

  it("shows the published post with a link, or explains there is no platform", async () => {
    vi.spyOn(analyticsApi, "metrics").mockResolvedValue(metrics());
    const { rerender } = render(<PostCard post={post({ status: "published", publishedAt: "2026-12-07T10:00:00.000Z", externalUrl: "https://facebook.com/1" })} onChange={vi.fn()} onReview={vi.fn()} />);
    expect(await screen.findByRole("link", { name: "View on platform" })).toHaveAttribute("href", "https://facebook.com/1");
    rerender(<PostCard post={post({ status: "published", publishedAt: "2026-12-07T10:00:00.000Z" })} onChange={vi.fn()} onReview={vi.fn()} />);
    expect(screen.getByText(/No platform connected - use Export to post it yourself/)).toBeInTheDocument();
  });

  it("records results on a published post and then shows them", async () => {
    vi.spyOn(analyticsApi, "metrics").mockRejectedValue(new ApiError(404, "not_found"));
    const save = vi.spyOn(analyticsApi, "saveMetrics").mockResolvedValue(metrics({ notes: "Reels outperformed" }));
    card({ status: "published", publishedAt: "2026-12-07T10:00:00.000Z" });
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText("Reach"), "1200");
    await u.type(screen.getByLabelText("Likes"), "80");
    await u.type(screen.getByLabelText("Notes"), "Reels outperformed");
    await u.click(screen.getByRole("button", { name: "Save results" }));
    expect(save).toHaveBeenCalledWith("p1", { reach: 1200, likes: 80, comments: 0, shares: 0, notes: "Reels outperformed" });
    expect(await screen.findByText("1,200")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit results" })).toBeInTheDocument();
  });

  it("generates and approves an image for a drafted post", async () => {
    const images = vi.mocked(mediaApi.images).mockResolvedValueOnce([]).mockResolvedValue([image()]);
    vi.spyOn(mediaApi, "makeImage").mockResolvedValue(image());
    const review = vi.spyOn(mediaApi, "reviewImage").mockResolvedValue(image({ status: "approved" }));
    card();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Generate image" }));
    expect(images).toHaveBeenCalled();
    await u.click(await screen.findByRole("button", { name: "Approve image" }));
    expect(review).toHaveBeenCalledWith("i1", "approve");
  });

  it("caps images at five per post", async () => {
    vi.mocked(mediaApi.images).mockResolvedValue([image({ id: "i1" }), image({ id: "i2" }), image({ id: "i3" }), image({ id: "i4" }), image({ id: "i5" })]);
    card();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Generate/ })).not.toBeInTheDocument());
  });
});

describe("review page", () => {
  const review = (over = {}) => {
    const onChange = vi.fn(async () => undefined);
    const onBack = vi.fn();
    render(<Review post={post(over)} onBack={onBack} onChange={onChange} />);
    return { onChange, onBack };
  };

  beforeEach(() => {
    vi.spyOn(postsApi, "generations").mockResolvedValue([run()]);
  });

  it("shows the draft, the platform and the recorded attempts", async () => {
    review();
    expect(screen.getByRole("heading", { name: "Review & Approve Content" })).toBeInTheDocument();
    expect(screen.getByText("Warm winter")).toBeInTheDocument();
    expect(screen.getByText("instagram")).toBeInTheDocument();
    expect(await screen.findByText(/Attempt 1 · completed/)).toBeInTheDocument();
    expect(screen.getByText(/No image yet. Generate one from the post card/)).toBeInTheDocument();
  });

  it("edits the draft content and saves it", async () => {
    const edit = vi.spyOn(postsApi, "editPost").mockResolvedValue(post());
    review();
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Edit Content" }));
    const headline = screen.getByLabelText("Headline");
    await u.clear(headline);
    await u.type(headline, "Warmest winter");
    const tags = screen.getByLabelText("Hashtags");
    await u.clear(tags);
    await u.type(tags, "#cozy #latte");
    await u.click(screen.getByRole("button", { name: "Save changes" }));
    expect(edit).toHaveBeenCalledWith("p1", { headline: "Warmest winter", body: "Come in from the cold.", hashtags: ["#cozy", "#latte"], imagePrompt: "a latte" });
  });

  it("regenerates only with feedback, then returns to the studio", async () => {
    const regenerate = vi.spyOn(postsApi, "regeneratePost").mockResolvedValue(post({ status: "queued" }));
    const { onBack, onChange } = review();
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(screen.getByRole("button", { name: "Regenerate with feedback" })).toBeDisabled();
    await u.type(screen.getByLabelText("Regeneration feedback"), "Make the benefit specific");
    await u.click(screen.getByRole("button", { name: "Regenerate with feedback" }));
    expect(regenerate).toHaveBeenCalledWith("p1", "Make the benefit specific");
    expect(onChange).toHaveBeenCalled();
    expect(onBack).toHaveBeenCalled();
  });

  it("approves and rejects, and keeps them disabled for a post that is not ready", async () => {
    const reviewPost = vi.spyOn(postsApi, "reviewPost").mockResolvedValue(post({ status: "approved" }));
    const { onBack } = review();
    const u = userEvent.setup();
    await u.click(screen.getByRole("button", { name: "Approve" }));
    expect(reviewPost).toHaveBeenCalledWith("p1", "approve");
    expect(onBack).toHaveBeenCalled();
    cleanup();
    review({ status: "rejected" });
    expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeDisabled();
    expect(screen.getByText("Rejected")).toBeInTheDocument();
  });

  it("exports the post as a zip download", async () => {
    const exportUrl = vi.spyOn(publishingApi, "exportBlobUrl").mockResolvedValue("blob:zip");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    review();
    await userEvent.setup().click(screen.getByRole("button", { name: "Export" }));
    expect(exportUrl).toHaveBeenCalledWith("p1");
    expect(click).toHaveBeenCalled();
  });

  it("shows a history failure with a retry", async () => {
    vi.mocked(postsApi.generations).mockRejectedValue(new ApiError(500, "internal_error"));
    review();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
    expect(screen.getByRole("button", { name: "Retry history" })).toBeInTheDocument();
  });
});
