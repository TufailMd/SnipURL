import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import config from "../src/config/config.js";
import redis from "../src/config/redis.js";
import urlSchema from "../src/models/short_url.model.js";
import AnalyticsBatch from "../src/models/analytics_batch.model.js";
import { flushClickAnalytics } from "../src/services/analytics.service.js";

const testId = randomUUID();
const shortUrl = `recovery-${testId}`;
const clickKey = `analytics:clicks:${shortUrl}`;
const processingKey = `analytics:processing:${shortUrl}`;
const testClicks = 7;

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }

  console.log(`PASS: ${message}`);
};

const run = async () => {
  let mongoConnected = false;
  let redisConnected = false;

  const originalEval = redis.eval.bind(redis);

  try {
    // 1. Connect to MongoDB.
    await mongoose.connect(config.MONGO_URI);
    mongoConnected = true;

    // 2. Verify Redis connection.
    await redis.ping();
    redisConnected = true;

    // 3. Ensure MongoDB indexes are initialized.
    await AnalyticsBatch.init();

    // 4. Create temporary URL.
    await urlSchema.create({
      full_url: "https://example.com/recovery-test",
      short_url: shortUrl,
      clicks: 0,
    });

    // 5. Add click counter to Redis.
    await redis.set(clickKey, String(testClicks));

    // Inject one failure specifically during compare-and-delete.
    let failureInjected = false;

    redis.eval = async (...args) => {
      const [script] = args;

      if (
        script.includes("local existingBatchId") &&
        script.includes("redis.call('HGET'") &&
        !failureInjected
      ) {
        failureInjected = true;

        throw new Error("INJECTED: Redis deletion unavailable");
      }

      return originalEval(...args);
    };

    console.log("\n--- First flush: inject Redis deletion failure ---");

    await flushClickAnalytics();

    // Restore the real Redis eval implementation.
    redis.eval = originalEval;

    assert(failureInjected, "Redis deletion failure was injected");

    const firstUrl = await urlSchema
      .findOne({
        short_url: shortUrl,
      })
      .lean();

    assert(
      firstUrl?.clicks === testClicks,
      "MongoDB committed the click count",
    );

    assert(
      (await redis.exists(processingKey)) === 1,
      "Processing batch survived Redis deletion failure",
    );

    console.log("\n--- Second flush: retry after recovery ---");

    await flushClickAnalytics();

    const secondUrl = await urlSchema
      .findOne({
        short_url: shortUrl,
      })
      .lean();

    assert(
      secondUrl?.clicks === testClicks,
      "Retry did not double-count clicks",
    );

    assert(
      (await redis.exists(processingKey)) === 0,
      "Processing batch was deleted after successful retry",
    );

    console.log("\nAnalytics recovery test PASSED");
  } catch (error) {
    console.error("\nAnalytics recovery test FAILED:");
    console.error(error);

    process.exitCode = 1;
  } finally {
    // Always restore the original Redis implementation.
    redis.eval = originalEval;

    // Cleanup only resources that connected successfully.
    try {
      if (redisConnected) {
        await redis.del(clickKey, processingKey);
      }

      if (mongoConnected) {
        await urlSchema.deleteOne({
          short_url: shortUrl,
        });

        await AnalyticsBatch.deleteMany({
          shortUrl,
        });
      }

      console.log("Temporary test data cleaned up");
    } catch (cleanupError) {
      console.error("Cleanup failed:", cleanupError);
      process.exitCode = 1;
    } finally {
      // Disconnect only successfully connected resources.
      if (redisConnected) {
        redis.disconnect();
      }

      if (mongoConnected) {
        await mongoose.disconnect();
      }
    }
  }
};

run();
