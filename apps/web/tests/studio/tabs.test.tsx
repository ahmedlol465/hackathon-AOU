// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Tabs } from "../../src/shared/ui/Tabs";
import { setLocale } from "../../src/shared/i18n";

afterEach(() => { cleanup(); localStorage.clear(); });
function Example() {
  const [value, setValue] = useState("one");
  return <><Tabs id="review" label="Rounds" value={value} onChange={setValue} items={[{ value: "one", label: "One" }, { value: "two", label: "Two", disabled: true }, { value: "three", label: "Three" }]} /><div role="tabpanel" id="review-panel" aria-labelledby={`review-tab-${value}`}>{value}</div></>;
}
it.each(["en", "ar"] as const)("keeps tab focus, selection and panel association aligned in %s", locale => {
  setLocale(locale); render(<Example />);
  const first = screen.getByRole("tab", { name: "One" }); first.focus();
  fireEvent.keyDown(first, { key: locale === "ar" ? "ArrowLeft" : "ArrowRight" });
  const last = screen.getByRole("tab", { name: "Three" });
  expect(document.activeElement).toBe(last);
  expect(last.getAttribute("aria-selected")).toBe("true");
  expect(last.getAttribute("aria-controls")).toBe(screen.getByRole("tabpanel").id);
  expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(last.id);
  fireEvent.keyDown(last, { key: "Home" }); expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: "End" }); expect(document.activeElement).toBe(last);
});
