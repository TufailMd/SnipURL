import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  redisScan: vi.fn(),
  redisEval: vi.fn(),
  redisType: vi.fn(),
  redisHgetall: vi.fn(),

  updateOne: vi.fn(),

  startSession: vi.fn(),
  withTransaction: vi.fn(),
  endSession: vi.fn(),

  batchCreate: vi.fn(),
  batchFindOne: vi.fn(),
  batchLean: vi.fn(),

  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock("mongoose", () => ({
  default: {
    startSession: mocks.startSession,
  },
}));

vi.mock("../models/analytics_batch.model.js", () => ({
  default: {
    create: mocks.batchCreate,
    findOne: mocks.batchFindOne,
  },
}));

vi.mock("../config/redis.js", () => ({
  default: {
    scan: mocks.redisScan,
    eval: mocks.redisEval,
    type: mocks.redisType,
    hgetall: mocks.redisHgetall,
  },
}));

vi.mock("../models/short_url.model.js", () => ({
  default: {
    updateOne: mocks.updateOne,
  },
}));

vi.mock("../utils/logger.js", () => ({
  default: {
    info: mocks.loggerInfo,
    warn: mocks.loggerWarn,
    error: mocks.loggerError,
    fatal: vi.fn(),
  },
}));

import { flushClickAnalytics } from "../services/analytics.service.js";

describe("Click Analytics Service", () => {
  let session;

  beforeEach(() => {
    vi.clearAllMocks();

    session = {
      withTransaction: mocks.withTransaction,
      endSession: mocks.endSession,
    };

    mocks.redisType.mockResolvedValue("hash");

    mocks.redisScan.mockImplementation(async () => ["0", []]);

    // Return success for both Redis Lua operations by default.
    mocks.redisEval.mockResolvedValue(1);

    mocks.redisHgetall.mockResolvedValue({
      batchId: "batch-123",
      clicks: "5",
    });

    mocks.updateOne.mockResolvedValue({
      matchedCount: 1,
      modifiedCount: 1,
    });

    mocks.batchCreate.mockResolvedValue([]);

    mocks.batchLean.mockResolvedValue(null);

    mocks.batchFindOne.mockReturnValue({
      lean: mocks.batchLean,
    });

    mocks.withTransaction.mockImplementation(async (callback) => {
      await callback();
    });

    mocks.endSession.mockResolvedValue(undefined);

    mocks.startSession.mockResolvedValue(session);
  });

  const mockProcessingBatch = (shortUrl = "abc123") => {
    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      if (pattern === "analytics:processing:*") {
        return ["0", [`analytics:processing:${shortUrl}`]];
      }

      return ["0", []];
    });
  };

  const getDeleteEvalCall = () => {
    return mocks.redisEval.mock.calls.find(([script]) =>
      script.includes("HGET"),
    );
  };

  it("should do nothing when there are no click counters", async () => {
    await flushClickAnalytics();

    expect(mocks.redisEval).not.toHaveBeenCalled();
    expect(mocks.redisHgetall).not.toHaveBeenCalled();
    expect(mocks.startSession).not.toHaveBeenCalled();
    expect(mocks.updateOne).not.toHaveBeenCalled();
  });

  it("should move clicks into a processing batch and persist them transactionally", async () => {
    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      if (pattern === "analytics:clicks:*") {
        return ["0", ["analytics:clicks:abc123"]];
      }

      if (pattern === "analytics:processing:*") {
        return ["0", ["analytics:processing:abc123"]];
      }

      return ["0", []];
    });

    await flushClickAnalytics();

    // First Lua call moves clicks into processing.
    // Second Lua call safely deletes the completed batch.
    expect(mocks.redisEval).toHaveBeenCalledTimes(2);

    const moveCall = mocks.redisEval.mock.calls[0];

    expect(moveCall[0]).toContain("redis.call('TYPE', KEYS[2])");
    expect(moveCall[0]).toContain("return -1");
    expect(moveCall[0]).toContain("processingType ~= 'hash'");
    expect(moveCall.slice(1)).toEqual([
      2,
      "analytics:clicks:abc123",
      "analytics:processing:abc123",
      expect.any(String),
    ]);

    const deleteCall = getDeleteEvalCall();

    expect(deleteCall).toBeDefined();
    expect(deleteCall[0]).toContain("HGET");
    expect(deleteCall[0]).toContain("ARGV[1]");
    expect(deleteCall.slice(1)).toEqual([
      1,
      "analytics:processing:abc123",
      "batch-123",
    ]);

    expect(mocks.startSession).toHaveBeenCalledOnce();
    expect(mocks.withTransaction).toHaveBeenCalledOnce();

    expect(mocks.batchCreate).toHaveBeenCalledWith(
      [{ batchId: "batch-123", shortUrl: "abc123", clicks: 5 }],
      { session },
    );

    expect(mocks.updateOne).toHaveBeenCalledWith(
      { short_url: "abc123" },
      { $inc: { clicks: 5 } },
      { session },
    );

    expect(mocks.endSession).toHaveBeenCalledOnce();

    expect(mocks.loggerInfo).toHaveBeenCalledWith(
      { shortUrl: "abc123", batchId: "batch-123", clicks: 5 },
      "Analytics batch flushed successfully",
    );
  });

  it("should recognize an already-applied batch using its unique batch ID", async () => {
    mockProcessingBatch();

    const duplicateError = Object.assign(new Error("Duplicate batch ID"), {
      code: 11000,
      keyPattern: { batchId: 1 },
    });

    mocks.batchCreate.mockRejectedValue(duplicateError);

    mocks.batchLean.mockResolvedValue({
      batchId: "batch-123",
      shortUrl: "abc123",
      clicks: 5,
    });

    await flushClickAnalytics();

    expect(mocks.batchCreate).toHaveBeenCalledOnce();

    expect(mocks.batchFindOne).toHaveBeenCalledWith({
      batchId: "batch-123",
    });

    expect(mocks.updateOne).not.toHaveBeenCalled();

    expect(mocks.redisEval).toHaveBeenCalledOnce();

    expect(mocks.redisEval.mock.calls[0][0]).toContain("HGET");

    expect(mocks.loggerInfo).toHaveBeenCalledWith(
      { shortUrl: "abc123", batchId: "batch-123" },
      "Analytics batch was already applied",
    );
  });

  it("should preserve the processing batch when MongoDB update fails", async () => {
    mockProcessingBatch();

    mocks.updateOne.mockRejectedValue(new Error("MongoDB unavailable"));

    await flushClickAnalytics();

    expect(mocks.batchCreate).toHaveBeenCalledOnce();
    expect(mocks.updateOne).toHaveBeenCalledOnce();

    // Only the initial processing move can happen.
    // The batch must not be deleted.
    expect(mocks.redisEval).not.toHaveBeenCalled();

    expect(mocks.endSession).toHaveBeenCalledOnce();

    expect(mocks.loggerError).toHaveBeenCalled();
  });

  // FIX 1: Redis compare-and-delete failure
  it("should retain the batch when Redis compare-and-delete fails", async () => {
    mockProcessingBatch();

    // Simulate successful MongoDB persistence followed by Redis failure.
    mocks.redisEval.mockImplementation(async (script) => {
      if (script.includes("HGET")) {
        throw new Error("Redis unavailable");
      }

      return 1;
    });

    await flushClickAnalytics();

    expect(mocks.batchCreate).toHaveBeenCalledOnce();
    expect(mocks.updateOne).toHaveBeenCalledOnce();

    expect(mocks.redisEval).toHaveBeenCalledOnce();

    expect(mocks.endSession).toHaveBeenCalledOnce();

    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it("should preserve the batch when its short URL does not exist", async () => {
    mockProcessingBatch("missing123");

    mocks.updateOne.mockResolvedValue({
      matchedCount: 0,
      modifiedCount: 0,
    });

    await flushClickAnalytics();

    expect(mocks.batchCreate).toHaveBeenCalledOnce();

    expect(mocks.updateOne).toHaveBeenCalledWith(
      { short_url: "missing123" },
      { $inc: { clicks: 5 } },
      { session },
    );

    // No compare-and-delete after transaction failure.
    expect(mocks.redisEval).not.toHaveBeenCalled();

    expect(mocks.endSession).toHaveBeenCalledOnce();
  });

  // FIX 2: Batch ID mismatch
  it("should not delete a processing batch when its ID has changed", async () => {
    mockProcessingBatch();

    // MongoDB transaction succeeds, but Redis reports
    // that the processing batch ID no longer matches.
    mocks.redisEval.mockImplementation(async (script) => {
      if (script.includes("HGET")) {
        return 0;
      }

      return 1;
    });

    await flushClickAnalytics();

    expect(mocks.batchCreate).toHaveBeenCalledOnce();
    expect(mocks.updateOne).toHaveBeenCalledOnce();

    expect(mocks.redisEval).toHaveBeenCalledOnce();

    expect(mocks.redisEval.mock.calls[0][0]).toContain("HGET");

    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      { shortUrl: "abc123", batchId: "batch-123" },
      "Processing batch was not deleted because its ID changed or it no longer exists",
    );

    expect(mocks.loggerInfo).not.toHaveBeenCalledWith(
      expect.anything(),
      "Analytics batch flushed successfully",
    );
  });

  it("should not double-count a batch when retrying after Redis deletion fails", async () => {
    mockProcessingBatch();

    const duplicateError = Object.assign(new Error("Duplicate batch ID"), {
      code: 11000,
      keyPattern: { batchId: 1 },
    });

    // First compare-and-delete fails.
    // Second compare-and-delete succeeds.
    mocks.redisEval
      .mockRejectedValueOnce(new Error("Redis unavailable"))
      .mockResolvedValueOnce(1);

    // First transaction commits.
    // Second transaction detects the existing batch.
    mocks.batchCreate
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(duplicateError);

    mocks.batchLean.mockResolvedValue({
      batchId: "batch-123",
      shortUrl: "abc123",
      clicks: 5,
    });

    // First attempt.
    await flushClickAnalytics();

    expect(mocks.updateOne).toHaveBeenCalledTimes(1);

    // Retry the same processing batch.
    await flushClickAnalytics();

    expect(mocks.batchCreate).toHaveBeenCalledTimes(2);

    // The duplicate batch is detected before another increment.
    expect(mocks.updateOne).toHaveBeenCalledTimes(1);

    expect(mocks.batchFindOne).toHaveBeenCalledWith({
      batchId: "batch-123",
    });

    expect(mocks.redisEval).toHaveBeenCalledTimes(2);
  });

  it("should not treat a different duplicate-key error as an applied analytics batch", async () => {
    mockProcessingBatch();

    const duplicateError = Object.assign(new Error("Duplicate short URL"), {
      code: 11000,
      keyPattern: { short_url: 1 },
    });

    mocks.batchCreate.mockRejectedValue(duplicateError);

    await flushClickAnalytics();

    expect(mocks.batchFindOne).not.toHaveBeenCalled();

    expect(mocks.updateOne).not.toHaveBeenCalled();

    // The processing batch remains untouched.
    expect(mocks.redisEval).not.toHaveBeenCalled();

    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it("should preserve malformed processing keys and continue processing valid batches", async () => {
    const malformedKey = "analytics:processing:bad123";
    const validKey = "analytics:processing:good123";

    // Return one malformed key and one valid processing key.
    mocks.redisScan.mockImplementation(async (cursor, match, pattern) => {
      if (pattern === "analytics:processing:*") {
        return ["0", [malformedKey, validKey]];
      }

      return ["0", []];
    });

    // Simulate WRONGTYPE: bad123 is a string, good123 is a hash.
    mocks.redisType.mockImplementation(async (key) => {
      return key === malformedKey ? "string" : "hash";
    });

    await flushClickAnalytics();

    // Both processing keys must be inspected.
    expect(mocks.redisType).toHaveBeenCalledWith(malformedKey);
    expect(mocks.redisType).toHaveBeenCalledWith(validKey);

    // HGETALL must only run for the valid hash.
    expect(mocks.redisHgetall).toHaveBeenCalledOnce();
    expect(mocks.redisHgetall).toHaveBeenCalledWith(validKey);

    // Only the valid batch should reach MongoDB.
    expect(mocks.batchCreate).toHaveBeenCalledOnce();
    expect(mocks.updateOne).toHaveBeenCalledWith(
      { short_url: "good123" },
      { $inc: { clicks: 5 } },
      { session },
    );

    // The malformed key must be preserved.
    expect(mocks.loggerError).toHaveBeenCalledWith(
      {
        shortUrl: "bad123",
        processingKey: malformedKey,
        actualType: "string",
        expectedType: "hash",
      },
      "Invalid Redis analytics processing key type. Key preserved for investigation.",
    );

    // The valid batch should still be deleted after persistence.
    expect(mocks.redisEval).toHaveBeenCalledOnce();
    expect(mocks.redisEval.mock.calls[0][0]).toContain("HGET");
  });
});
