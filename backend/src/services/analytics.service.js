import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import redis from "../config/redis.js";
import urlSchema from "../models/short_url.model.js";
import AnalyticsBatch from "../models/analytics_batch.model.js";
import logger from "../utils/logger.js";

const CLICK_KEY_PREFIX = "analytics:clicks:";
const PROCESSING_KEY_PREFIX = "analytics:processing:";

const scanKeys = async (pattern) => {
  let cursor = "0";
  const keys = [];

  do {
    const [nextCursor, batch] = await redis.scan(
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      100,
    );

    cursor = nextCursor;
    keys.push(...batch);
  } while (cursor !== "0");

  return keys;
};

// Atomically move clicks into a stable Redis processing batch.
const moveClicksToProcessing = async (clickKey, processingKey) => {
  const batchId = randomUUID();

  return redis.eval(
    `
    local processingType = redis.call('TYPE', KEYS[2]).ok

    if processingType ~= 'none' then
      if processingType ~= 'hash' then
        return -1
      end

      return 0
    end

    local clicks = redis.call('GET', KEYS[1])

    if not clicks then
      return 0
    end

    redis.call(
      'HSET',
      KEYS[2],
      'batchId',
      ARGV[1],
      'clicks',
      clicks
    )

    redis.call('DEL', KEYS[1])

    return 1
    `,
    2,
    clickKey,
    processingKey,
    batchId,
  );
};

// Delete only if the processing batch ID still matches.
const deleteProcessingBatch = async (processingKey, batchId) => {
  return redis.eval(
    `
    local existingBatchId = redis.call('HGET', KEYS[1], 'batchId')

    if existingBatchId ~= ARGV[1] then
      return 0
    end

    return redis.call('DEL', KEYS[1])
    `,
    1,
    processingKey,
    batchId,
  );
};

// Apply a batch exactly once using a MongoDB transaction.
const applyAnalyticsBatch = async ({ batchId, shortUrl, clicks }) => {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      await AnalyticsBatch.create([{ batchId, shortUrl, clicks }], { session });

      const result = await urlSchema.updateOne(
        { short_url: shortUrl },
        { $inc: { clicks } },
        { session },
      );

      if (result.matchedCount !== 1) {
        throw new Error(`Short URL not found: ${shortUrl}`);
      }
    });

    return "applied";
  } catch (error) {
    // Handle retries when this batch was already committed.
    if (error.code === 11000 && error.keyPattern?.batchId === 1) {
      const existingBatch = await AnalyticsBatch.findOne({
        batchId,
      }).lean();

      if (
        existingBatch &&
        existingBatch.shortUrl === shortUrl &&
        existingBatch.clicks === clicks
      ) {
        return "already-applied";
      }
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

export const flushClickAnalytics = async () => {
  try {
    // 1. Find new click counters.
    const clickKeys = await scanKeys(`${CLICK_KEY_PREFIX}*`);

    // 2. Move counters into stable processing batches.
    for (const clickKey of clickKeys) {
      const shortUrl = clickKey.replace(CLICK_KEY_PREFIX, "");
      const processingKey = `${PROCESSING_KEY_PREFIX}${shortUrl}`;

      const moveResult = await moveClicksToProcessing(clickKey, processingKey);

      if (moveResult === -1) {
        logger.error(
          {
            clickKey,
            processingKey,
          },
          "Cannot move clicks because the processing key has an invalid Redis type. Both keys preserved.",
        );
      }
    }

    // 3. Find pending processing batches.
    const processingKeys = await scanKeys(`${PROCESSING_KEY_PREFIX}*`);

    if (processingKeys.length === 0) {
      logger.info("No click analytics to flush");
      return;
    }

    // 4. Apply each batch transactionally.
    // A failed batch must not stop the remaining batches.
    for (const processingKey of processingKeys) {
      const shortUrl = processingKey.replace(PROCESSING_KEY_PREFIX, "");

      try {
        // Validate Redis key type before reading the batch.
        const keyType = await redis.type(processingKey);

        if (keyType !== "hash") {
          logger.error(
            {
              shortUrl,
              processingKey,
              actualType: keyType,
              expectedType: "hash",
            },
            "Invalid Redis analytics processing key type. Key preserved for investigation.",
          );

          continue;
        }

        const batch = await redis.hgetall(processingKey);

        const batchId = batch.batchId;
        const clicks = Number(batch.clicks);

        if (!batchId || !Number.isSafeInteger(clicks) || clicks <= 0) {
          logger.error(
            { shortUrl, processingKey },
            "Invalid analytics processing batch. Key preserved.",
          );

          continue;
        }

        const result = await applyAnalyticsBatch({
          batchId,
          shortUrl,
          clicks,
        });

        if (result === "already-applied") {
          logger.info(
            { shortUrl, batchId },
            "Analytics batch was already applied",
          );
        }

        // 5. Delete Redis batch only after MongoDB confirms success.
        const deleted = await deleteProcessingBatch(processingKey, batchId);

        if (deleted !== 1) {
          logger.warn(
            { shortUrl, batchId },
            "Processing batch was not deleted because its ID changed or it no longer exists",
          );

          continue;
        }

        logger.info(
          { shortUrl, batchId, clicks },
          "Analytics batch flushed successfully",
        );
      } catch (error) {
        logger.error(
          { err: error, shortUrl, processingKey },
          "Failed to process analytics batch. Remaining batches will continue.",
        );

        continue;
      }
    }
  } catch (error) {
    logger.error({ err: error }, "Analytics flush failed");
  }
};
