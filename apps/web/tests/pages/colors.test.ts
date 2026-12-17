import { describe, expect, it } from "vitest";
import { cssColor, UNKNOWN_COLOR } from "@aou/shared";

describe("a brand colour a person typed", () => {
  it("shows as the colour they meant, in either language", () => {
    expect(cssColor("أزرق")).toBe("#1e6fd9");
    expect(cssColor("blue")).toBe("#1e6fd9");
    expect(cssColor("أسود")).toBe("#111111");
    expect(cssColor("ازرق فاتح")).toContain("color-mix");
  });

  it("passes a hex through, with or without the hash", () => {
    expect(cssColor("#0af")).toBe("#0af");
    expect(cssColor("1e6fd9")).toBe("#1e6fd9");
    expect(cssColor("rgb(1, 2, 3)")).toBe("rgb(1, 2, 3)");
  });

  it("shows something neutral rather than black or white for a value it cannot read", () => {
    expect(cssColor("دافئ")).toBe(UNKNOWN_COLOR);
    expect(cssColor("")).toBe(UNKNOWN_COLOR);
  });
});
