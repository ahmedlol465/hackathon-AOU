// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PostChat } from "../../src/features/posts/PostChat";
import { postsApi } from "../../src/features/posts/posts.api";
import { setLanguage } from "../../src/shared/i18n";
import { business, post } from "../support/fixtures";

beforeEach(() => { setLanguage("en"); sessionStorage.clear(); vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 7, 12, 0, 0).getTime()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); });
const start = () => {
  render(<PostChat business={business} channels={["instagram"]} onCreated={vi.fn(async () => undefined)} />);
  fireEvent.change(screen.getByLabelText("Content brief"), { target: { value: "Our winter menu" } });
};
it("requires both date and hour, and rejects a post less than 30 minutes away", () => {
  const request = vi.spyOn(postsApi, "requestPost"); start();
  fireEvent.change(screen.getByLabelText("Publishing date"), { target: { value: "2026-12-07" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate content" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Select both a publishing date and a time.");
  fireEvent.change(screen.getByLabelText("Publishing time"), { target: { value: "12:29" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate content" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Schedule at least 30 minutes from now.");
  expect(request).not.toHaveBeenCalled();
});
it("accepts exactly 30 minutes and sends the selected local hours as an ISO instant", async () => {
  const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post()); start();
  fireEvent.change(screen.getByLabelText("Publishing date"), { target: { value: "2026-12-07" } });
  fireEvent.change(screen.getByLabelText("Publishing time"), { target: { value: "12:30" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate content" }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledWith(business.id, "Our winter menu", expect.objectContaining({ publishAt: new Date(2026, 11, 7, 12, 30).toISOString() }));
});
it("keeps scheduling optional and rejects a time without a date", async () => {
  const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue(post()); start();
  fireEvent.change(screen.getByLabelText("Publishing time"), { target: { value: "15:00" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate content" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Select both a publishing date and a time.");
  fireEvent.change(screen.getByLabelText("Publishing time"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate content" }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request.mock.calls[0]![2]?.publishAt).toBeUndefined();
});
