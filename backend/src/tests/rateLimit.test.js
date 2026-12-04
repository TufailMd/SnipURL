
import { describe, it, expect, vi, beforeAll } from "vitest";
import request from "supertest";
import redis from "../config/redis.js";

const mocks = vi.hoisted(() => ({
  createShortUrlWithoutUser: vi.fn(),
  createShortUrlWithUser: vi.fn(),
}));

vi.mock("../services/short_url.service.js", () => ({
  createShortUrlWithoutUser: mocks.createShortUrlWithoutUser,
  createShortUrlWithUser: mocks.createShortUrlWithUser,
}));

import app from "../../app.js";

// Generate a fresh private test IP for every test run.
const testIp = `10.${Math.floor(Math.random() * 256)}.${Math.floor(
  Math.random() * 256,
)}.${Math.floor(Math.random() * 256)}`;

describe("Redis Rate Limiter Integration", () => {
  beforeAll(async () => {
    await redis.ping();
    mocks.createShortUrlWithoutUser.mockResolvedValue("testslug");
  });

  it("should allow 10 requests and reject the 11th request", async () => {
    const statuses = [];

    for (let i = 0; i < 10; i++) {
      const response = await request(app)
        .post("/api/create")
        .set("X-Forwarded-For", testIp)
        .send({
          url: "https://example.com",
        });

      statuses.push(response.status);
    }

    expect(statuses).toEqual(Array(10).fill(200));

    const blockedResponse = await request(app)
      .post("/api/create")
      .set("X-Forwarded-For", testIp)
      .send({
        url: "https://example.com",
      });

    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.body.success).toBe(false);
    expect(blockedResponse.body.message).toBe(
      "Too many URL creation requests. Please try again later.",
    );
  });
});
