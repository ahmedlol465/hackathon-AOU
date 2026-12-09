// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Auth } from "../src/features/auth/Auth";
import { authApi } from "../src/features/auth/auth.api";
import { BusinessList } from "../src/features/business/BusinessList";
import { businessApi } from "../src/features/business/business.api";
import { PostChat } from "../src/features/posts/PostChat";
import { postsApi } from "../src/features/posts/posts.api";
import { AiText } from "../src/shared/ui/AiText";
import { generationErrorMessage } from "../src/shared/api/http";
import { getLocale, setLocale } from "../src/shared/i18n";
import type { Business } from "@aou/shared";
import { useAction } from "../src/shared/hooks/useAction";
import { renderHook } from "@testing-library/react";

beforeEach(() => { sessionStorage.clear(); setLocale("en"); });
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });

it("toggles password visibility with a labeled eye button without submitting, and hides it when switching modes", () => {
  const login = vi.spyOn(authApi, "login");
  render(<Auth onDone={vi.fn()} />);
  const password = screen.getByLabelText("Password");
  fireEvent.change(password, { target: { value: "my-password-123" } });
  expect(password).toHaveAttribute("type", "password");
  const show = screen.getByRole("button", { name: "Show password" });
  expect(show.querySelector("svg")).not.toBeNull();
  fireEvent.click(show);
  expect(password).toHaveAttribute("type", "text");
  expect(password).toHaveValue("my-password-123");
  expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  expect(login).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Don't have an account/ }));
  expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
});

it("ignores a second action while the first request is in flight and unlocks after failure", async () => {
  const { result } = renderHook(() => useAction());
  let reject!: (reason: Error) => void;
  const action = vi.fn(() => new Promise<string>((_, fail) => { reject = fail; }));
  let first!: Promise<string | undefined>;
  act(() => { first = result.current.run(action); void result.current.run(action); });
  expect(action).toHaveBeenCalledTimes(1);
  expect(result.current.busy).toBe(true);
  await act(async () => { reject(new Error("offline")); await first; });
  expect(result.current.busy).toBe(false);
  await act(async () => { expect(await result.current.run(async () => "retry succeeds")).toBe("retry succeeds"); });
});

it("keeps the composer usable when refresh fails after a successful post request", async () => {
  const request = vi.spyOn(postsApi, "requestPost").mockResolvedValue({ id: "new-post" } as Awaited<ReturnType<typeof postsApi.requestPost>>);
  render(<PostChat business={{ id: "b" } as Business} channels={["instagram"]} onCreated={vi.fn().mockRejectedValue(new Error("offline"))} />);
  fireEvent.change(screen.getByLabelText("Content brief"), { target: { value: "Coffee for study time" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate content" }));
  await waitFor(() => expect(screen.getByLabelText("Content brief")).toBeEnabled());
  expect(screen.getByLabelText("Content brief")).toHaveValue("");
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("alert")).toHaveTextContent("Network error");
});

it("switches the interface, document direction and title immediately and persists the selection", () => {
  render(<Auth onDone={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Interface language"), { target: { value: "ar" } });
  expect(document.documentElement).toHaveAttribute("dir", "rtl");
  expect(document.documentElement).toHaveAttribute("lang", "ar");
  expect(screen.getByRole("button", { name: "تسجيل الدخول" })).toBeInTheDocument();
  expect(document.title).toContain("مساحة عملك التسويقية");
  expect(getLocale()).toBe("ar");
  fireEvent.change(screen.getByLabelText("لغة الواجهة"), { target: { value: "en" } });
  expect(document.documentElement.dir).toBe("ltr");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
});

it("blocks registration without country and description, then submits complete normalized context", async () => {
  const create = vi.spyOn(businessApi, "createBusiness").mockResolvedValue({ id: "b" } as Business);
  const created = vi.fn();
  render(<BusinessList businesses={[]} onOpen={vi.fn()} onCreated={created} />);
  fireEvent.change(screen.getByLabelText("Business name"), { target: { value: " Cafe " } });
  fireEvent.change(screen.getByLabelText("Industry"), { target: { value: " food " } });
  fireEvent.click(screen.getByRole("button", { name: "Register business" }));
  expect(create).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Country")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Business description")).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(screen.getByLabelText("Country"), { target: { value: "EG" } });
  fireEvent.change(screen.getByLabelText("Business description"), { target: { value: " Specialty coffee for local students. " } });
  fireEvent.change(screen.getByLabelText("Content language"), { target: { value: "ar" } });
  fireEvent.click(screen.getByRole("button", { name: "Register business" }));
  await waitFor(() => expect(created).toHaveBeenCalled());
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: "Cafe", industry: "food", country: "EG", description: "Specialty coffee for local students.", intake: { language: "ar" } }));
});

it("exposes sources through a visible button and explains invalid or duplicate sources", async () => {
  vi.spyOn(postsApi, "saveSource").mockImplementation(async (_bid, source) => ({ ...source, id: source.id ?? "source-1", origin: "manual", pageStatus: "unavailable" }));
  render(<PostChat business={{ id: "b" } as Business} channels={["instagram"]} onCreated={vi.fn()} />);
  expect(screen.queryByLabelText("Evidence source URL")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Add sources" }));
  expect(screen.getByRole("button", { name: "Hide source form" })).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByRole("button", { name: "Save source" }));
  expect(screen.getByRole("alert")).toHaveTextContent("valid source URL");
  const fill = async () => {
    fireEvent.change(screen.getByLabelText("Evidence source URL"), { target: { value: "https://example.com/reviews" } });
    fireEvent.change(screen.getByLabelText("Evidence observation date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Evidence observation"), { target: { value: "Customers ask for quieter seating." } });
    fireEvent.click(screen.getByRole("button", { name: "Save source" }));
    await waitFor(() => expect(screen.getByText(/1.*sources added/)).toBeInTheDocument());
  };
  await fill();
  await fill();
  expect(screen.getByRole("alert")).toHaveTextContent("already been added");
});

it("renders model prose as readable blocks and keeps supplied HTML inert", () => {
  const { container } = render(<AiText text={'## الجمهور\n- **الهدف**: قهوة جيدة\n- خدمة سريعة\n\n<img src=x onerror=alert(1)>'} />);
  expect(screen.getByRole("heading", { name: "الجمهور" })).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(container.querySelector("img")).toBeNull();
  expect(container.firstChild).toHaveAttribute("dir", "auto");
});

it("keeps schema internals out of user-facing generation errors", () => {
  act(() => setLocale("ar"));
  const message = generationErrorMessage('Invalid agent output: [{"expected":"array","received":"string"}]');
  expect(message).toContain("تقدمك محفوظ");
  expect(message).not.toMatch(/Invalid|expected|received/);
});

it("preserves the unfinished brief and sources across language changes and returning to the composer", () => {
  const props = { business: { id: "draft-owner", ownerId: "account" } as Business, channels: ["instagram"], onCreated: vi.fn() };
  const { unmount } = render(<PostChat {...props} />);
  fireEvent.change(screen.getByLabelText("Content brief"), { target: { value: "An unfinished idea in the owner's own words" } });
  act(() => setLocale("ar"));
  expect(screen.getByLabelText("طلب المحتوى")).toHaveValue("An unfinished idea in the owner's own words");
  unmount(); render(<PostChat {...props} />);
  expect(screen.getByLabelText("طلب المحتوى")).toHaveValue("An unfinished idea in the owner's own words");
});
