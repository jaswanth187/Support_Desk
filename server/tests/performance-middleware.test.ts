import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { performanceMiddleware } from "../src/middlewares/performance.middleware.js";

const app = express();
app.use(performanceMiddleware);
app.get("/measured", (_req, res) => {
  res.sendStatus(204);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("performance middleware", () => {
  it("adds a request ID and logs response timing without query parameters", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    const response = await request(app)
      .get("/measured?private=value")
      .expect(204);

    const requestId = response.headers["x-request-id"];
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId,
        timestamp: expect.any(String),
        method: "GET",
        path: "/measured",
        statusCode: 204,
        durationMs: expect.any(Number),
      })
    );
  });
});
