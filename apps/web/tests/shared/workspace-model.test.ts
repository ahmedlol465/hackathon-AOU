import { describe, expect, it } from "vitest";
import { WORKING, nextPage, progressOf } from "../../src/shared/model/workspace";
import { data, draftStrategy, entry, post } from "../support/fixtures";

describe("workspace workflow model", () => {
  it("walks the setup steps in order", () => {
    expect(nextPage(data({ profile: null, strategy: null, calendar: [] }))).toBe("business");
    expect(nextPage(data({ strategy: null, calendar: [] }))).toBe("creating");
    expect(nextPage(data({ strategy: draftStrategy, calendar: [] }))).toBe("plan");
    expect(nextPage(data({ calendar: [entry()] }))).toBe("plan");          // approved strategy, calendar not approved
    expect(nextPage(data({ calendar: [entry({ status: "approved" })] }))).toBe("studio");
  });

  it("reports each step only when it is really finished", () => {
    expect(progressOf(data({ profile: null }))).toEqual({ profile: false, strategy: true, calendar: false });
    expect(progressOf(data({ strategy: draftStrategy }))).toEqual({ profile: true, strategy: false, calendar: false });
    expect(progressOf(data({ calendar: [] }))).toEqual({ profile: true, strategy: true, calendar: false });
    expect(progressOf(data({ calendar: [entry({ status: "approved" })] }))).toEqual({ profile: true, strategy: true, calendar: true });
    expect(progressOf(data({ calendar: [entry({ status: "approved" }), entry({ id: "e2" })] })).calendar).toBe(false);
  });

  it("treats only in-flight statuses as working", () => {
    expect([...WORKING].sort()).toEqual(["queued", "researching", "reviewing", "writing"]);
    for (const status of ["draft_ready", "approved", "rejected", "failed", "published"] as const) {
      expect(WORKING.has(post({ status }).status)).toBe(false);
    }
  });
});
