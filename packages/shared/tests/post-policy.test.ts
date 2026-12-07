import { expect, it } from "vitest";
import { POST_STATUSES, postAllows, type PostAction } from "../src/index.js";

const actions: PostAction[] = ["review", "edit", "retry", "regenerate", "generate_image", "publish", "start_generation", "process_generation"];

it("keeps published posts terminal and unknown stored statuses ineligible", () => {
  for (const action of actions) {
    expect(postAllows("published", action), action).toBe(false);
    expect(postAllows("unknown", action), action).toBe(false);
  }
});

it("requires approval to publish and failure to retry", () => {
  for (const status of POST_STATUSES) {
    expect(postAllows(status, "publish"), status).toBe(status === "approved");
    expect(postAllows(status, "retry"), status).toBe(status === "failed");
  }
});

it("does not regenerate approved content and allows images without restarting generation", () => {
  expect(postAllows("approved", "regenerate")).toBe(false);
  expect(postAllows("approved", "start_generation")).toBe(false);
  expect(postAllows("approved", "process_generation")).toBe(false);
  expect(postAllows("approved", "generate_image")).toBe(true);
  expect(postAllows("rejected", "regenerate")).toBe(true);
});
