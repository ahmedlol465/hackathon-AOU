import { expect, it } from "vitest";
import { validPublishTime } from "@aou/shared";

it("accepts exactly 30 minutes from now and rejects earlier or invalid instants", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  expect(validPublishTime("2026-12-07T14:30:00+02:00", now)).toBe(true);
  expect(validPublishTime("2026-12-07T12:29:59.999Z", now)).toBe(false);
  expect(validPublishTime("2026-12-07T12:31:00Z", now)).toBe(true);
  expect(validPublishTime("not-a-date", now)).toBe(false);
});
