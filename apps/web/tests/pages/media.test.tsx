// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Media } from "../../src/features/media/Media";
import { mediaApi } from "../../src/features/media/media.api";
import { data, draftStrategy, image, post } from "../support/fixtures";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:img");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const page = (over = {}) => {
  const refresh = vi.fn(async () => undefined);
  const go = vi.fn();
  render(<Media d={data(over)} refresh={refresh} go={go} />);
  return { refresh, go };
};

describe("media page", () => {
  it("is locked until the strategy is approved", () => {
    page({ strategy: draftStrategy, calendar: [], posts: [] });
    expect(screen.getByText("Media is locked")).toBeInTheDocument();
  });

  it("sends the user to the studio when no post is ready for images", async () => {
    const { go } = page({ posts: [], calendar: [] });
    expect(screen.getByText("No posts ready for images yet")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Go to Content Studio" }));
    expect(go).toHaveBeenCalledWith("studio");
  });

  it("generates the first image for a drafted post", async () => {
    vi.spyOn(mediaApi, "images").mockResolvedValue([]);
    const make = vi.spyOn(mediaApi, "makeImage").mockResolvedValue(image());
    page({ posts: [post()] });

    expect(await screen.findByText("No image yet. Generate one.")).toBeInTheDocument();
    const [first] = screen.getAllByRole("button", { name: "Generate Image" });
    await userEvent.setup().click(first!);
    expect(make).toHaveBeenCalledWith("p1");
  });

  it("previews generated images, switches between them and approves one", async () => {
    vi.spyOn(mediaApi, "images").mockResolvedValue([image({ id: "i1" }), image({ id: "i2" })]);
    vi.spyOn(mediaApi, "imageBlobUrl").mockImplementation(async (id: string) => `blob:${id}`);
    const review = vi.spyOn(mediaApi, "reviewImage").mockResolvedValue(image({ id: "i2", status: "approved" }));
    const { refresh } = page({ posts: [post()] });
    const u = userEvent.setup();

    const preview = await screen.findByRole("img", { name: "Generated marketing visual" });
    expect(preview).toHaveAttribute("src", "blob:i1");

    await u.click(screen.getByRole("button", { name: "Image 2" }));
    await waitFor(() => expect(screen.getByRole("img", { name: "Generated marketing visual" })).toHaveAttribute("src", "blob:i2"));

    await u.click(screen.getByRole("button", { name: "Approve image" }));
    expect(review).toHaveBeenCalledWith("i2", "approve");
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the post brief it is working from and the approved state of the image", async () => {
    vi.spyOn(mediaApi, "images").mockResolvedValue([image({ status: "approved" })]);
    vi.spyOn(mediaApi, "imageBlobUrl").mockResolvedValue("blob:img");
    page({ posts: [post({ request: "announce winter menu" })] });
    expect(await screen.findByLabelText("Brief")).toHaveValue("announce winter menu");
    const preview = await screen.findByRole("img", { name: "Generated marketing visual" });
    expect(within(preview.closest(".card") as HTMLElement).getByText("approved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });

  it("stops at five images per post", async () => {
    const many = Array.from({ length: 5 }, (_, i) => image({ id: `i${i}` }));
    vi.spyOn(mediaApi, "images").mockResolvedValue(many);
    vi.spyOn(mediaApi, "imageBlobUrl").mockResolvedValue("blob:img");
    page({ posts: [post()] });
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Generate Image" })[0]).toBeDisabled());
  });

  it("offers only drafted or approved posts", async () => {
    vi.spyOn(mediaApi, "images").mockResolvedValue([]);
    page({ posts: [post({ id: "p1", request: "first request" }), post({ id: "p2", request: "second request" }), post({ id: "p3", request: "rejected one", status: "rejected" })] });
    const select = await screen.findByLabelText("Post");
    expect(within(select).getAllByRole("option")).toHaveLength(2);
    expect(screen.queryByText("rejected one")).not.toBeInTheDocument();
  });
});
