import { describe, expect, it } from "vitest";

describe("legacy AI routes", () => {
  it("can be loaded without an OpenAI API key (so `next build` works on any machine)", async () => {
    const saved = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      for (const load of [
        () => import("../../app/api/build-blueprint/route"),
        () => import("../../app/api/generate-speaker-notes/route"),
        () => import("../../app/api/review-presentation/route"),
        () => import("../../app/api/interpret-finding/route"),
        () => import("../../app/api/generate-presentation-plan/route"),
      ]) {
        await expect(load()).resolves.toHaveProperty("POST");
      }
    } finally {
      if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
    }
  });
});
