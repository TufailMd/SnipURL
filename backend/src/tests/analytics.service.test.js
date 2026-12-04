
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  redisScan: vi.fn(),
  redisGet: vi.fn(),
  redisEval: vi.fn(),
  redisDel: vi.fn(),
  bulkWrite: vi.fn(),
}));

vi.mock("../config/redis.js", () => ({
  default: {
    scan: mocks.redisScan,
    get: mocks.redisGet,
    eval: mocks.redisEval,
    del: mocks.redisDel,
  },
}));

vi.mock("../models/short_url.model.js", () => ({
  default: {
    bulkWrite: mocks.bulkWrite,
  },
}));

import { flushClickAnalytics } from "../services/analytics.service.js";

describe("Click Analytics Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      return ["0", []];
    });

    mocks.redisGet.mockResolvedValue(null);
    mocks.redisEval.mockResolvedValue(0);
    mocks.redisDel.mockResolvedValue(1);
    mocks.bulkWrite.mockResolvedValue({});
  });

  it("should persist Redis click counters to MongoDB", async () => {
    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      if (pattern === "analytics:clicks:*") {
        return ["0", ["analytics:clicks:abc123"]];
      }

      return ["0", []];
    });

    mocks.redisEval.mockResolvedValue(5);

    await flushClickAnalytics();

    expect(mocks.bulkWrite).toHaveBeenCalledWith([
      {
        updateOne: {
          filter: { short_url: "abc123" },
          update: { $inc: { clicks: 5 } },
        },
      },
    ]);

    expect(mocks.redisDel).toHaveBeenCalledWith(
      "analytics:processing:abc123",
    );
  });

  it("should do nothing when there are no click counters", async () => {
    await flushClickAnalytics();

    expect(mocks.bulkWrite).not.toHaveBeenCalled();
    expect(mocks.redisEval).not.toHaveBeenCalled();
    expect(mocks.redisDel).not.toHaveBeenCalled();
  });

  it("should preserve processing keys when MongoDB bulkWrite fails", async () => {
    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      if (pattern === "analytics:clicks:*") {
        return ["0", ["analytics:clicks:abc123"]];
      }

      return ["0", []];
    });

    mocks.redisEval.mockResolvedValue(3);
    mocks.bulkWrite.mockRejectedValue(new Error("MongoDB write failed"));

    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      await flushClickAnalytics();

      expect(mocks.bulkWrite).toHaveBeenCalled();
      expect(mocks.redisDel).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("should recover pending counters and combine them with new clicks", async () => {
    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      if (pattern === "analytics:processing:*") {
        return ["0", ["analytics:processing:abc123"]];
      }

      if (pattern === "analytics:clicks:*") {
        return ["0", ["analytics:clicks:abc123"]];
      }

      return ["0", []];
    });

    mocks.redisGet.mockResolvedValue("4");
    mocks.redisEval.mockResolvedValue(3);

    await flushClickAnalytics();

    expect(mocks.bulkWrite).toHaveBeenCalledWith([
      {
        updateOne: {
          filter: { short_url: "abc123" },
          update: { $inc: { clicks: 7 } },
        },
      },
    ]);

    expect(mocks.redisDel).toHaveBeenCalledWith(
      "analytics:processing:abc123",
    );
  });
});
