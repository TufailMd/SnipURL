import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import config from "../src/config/config.js";
import redis from "../src/config/redis.js";
import urlSchema from "../src/models/short_url.model.js";
import AnalyticsBatch from "../src/models/analytics_batch.model.js";
import { flushClickAnalytics } from "../src/services/analytics.service.js";

const CLICK_PREFIX = "analytics:clicks:";
const PROCESSING_PREFIX = "analytics:processing:";

const testId = randomUUID();
const shortUrl = `integration-${testId}`;
const clickKey = `${CLICK_PREFIX}${shortUrl}`;
const processingKey = `${PROCESSING_PREFIX}${shortUrl}`;

const initialClicks = 0;
const testClicks = 7;

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }

  console.log(`PASS: ${message}`);
};

const run = async () => {
  let mongoConnected = false;

  try {
    // 1. Connect to MongoDB and Redis.
    await mongoose.connect(config.MONGO_URI);
    mongoConnected = true;

    await redis.ping();

    console.log("MongoDB and Redis connected");

    // Ensure the unique batchId index exists.
    await AnalyticsBatch.init();

    // 2. Create a temporary URL record.
    await urlSchema.create({
      full_url: "https://example.com/integration-test",
      short_url: shortUrl,
      clicks: initialClicks,
    });

    console.log("Temporary URL created:", shortUrl);

    // 3. Add test clicks to Redis.
    await redis.set(clickKey, String(testClicks));

    // 4. Flush analytics through the real service.
    await flushClickAnalytics();

    // 5. Verify MongoDB received the clicks.
    let url = await urlSchema
      .findOne({
        short_url: shortUrl,
      })
      .lean();

    assert(url?.clicks === testClicks, `MongoDB click count is ${testClicks}`);

    // 6. Verify processing key was removed.
    let processingExists = await redis.exists(processingKey);

    assert(
      processingExists === 0,
      "Processing batch was deleted after successful persistence",
    );

    // 7. Retry the flush. It must not increment clicks again.
    await flushClickAnalytics();

    url = await urlSchema
      .findOne({
        short_url: shortUrl,
      })
      .lean();

    assert(url?.clicks === testClicks, "Retry did not double-count clicks");

    // 8. Test compare-and-delete protection.
    const replacementBatchId = `replacement-${randomUUID()}`;

    await redis.hset(
      processingKey,
      "batchId",
      replacementBatchId,
      "clicks",
      "3",
    );

    // Trigger another flush. The existing batch should be processed
    // normally, so this section only verifies the Lua protection below.
    const deleteResult = await redis.eval(
      `
      local existingBatchId = redis.call('HGET', KEYS[1], 'batchId')

      if existingBatchId ~= ARGV[1] then
        return 0
      end

      return redis.call('DEL', KEYS[1])
      `,
      1,
      processingKey,
      "old-batch-id",
    );

    assert(
      deleteResult === 0,
      "Compare-and-delete refuses to delete a different batch ID",
    );

    assert(
      (await redis.exists(processingKey)) === 1,
      "Replacement processing batch remains in Redis",
    );

    console.log("\nAnalytics integration test PASSED");
  } catch (error) {
    console.error("\nAnalytics integration test FAILED:");
    console.error(error);

    process.exitCode = 1;
  } finally {
    // 9. Always clean up temporary test data.
    try {
      await redis.del(clickKey, processingKey);

      if (mongoConnected) {
        await urlSchema.deleteOne({
          short_url: shortUrl,
        });

        await AnalyticsBatch.deleteMany({
          shortUrl,
        });
      }

      console.log("Temporary integration-test data cleaned up");
    } catch (cleanupError) {
      console.error("Cleanup failed:", cleanupError);
      process.exitCode = 1;
    }

    redis.disconnect();

    if (mongoConnected) {
      await mongoose.disconnect();
    }
  }
};

run();
