import redis from "../config/redis.js";
import urlSchema from "../models/short_url.model.js";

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

export const flushClickAnalytics = async () => {
  try {
    const clickData = new Map();

    // 1. Find existing processing counters from previous failed flushes
    const processingKeys = await scanKeys(`${PROCESSING_KEY_PREFIX}*`);

    for (const processingKey of processingKeys) {
      const shortUrl = processingKey.replace(PROCESSING_KEY_PREFIX, "");

      const clicks = await redis.get(processingKey);

      if (clicks) {
        clickData.set(shortUrl, {
          short_url: shortUrl,
          processing_key: processingKey,
          clicks: Number(clicks),
        });
      }
    }

    // 2. Find new click counters
    const clickKeys = await scanKeys(`${CLICK_KEY_PREFIX}*`);

    for (const key of clickKeys) {
      const shortUrl = key.replace(CLICK_KEY_PREFIX, "");
      const processingKey = `${PROCESSING_KEY_PREFIX}${shortUrl}`;

      // Atomically move current clicks to processing
      const clicks = await redis.eval(
        `
        local clicks = redis.call('GET', KEYS[1])

        if not clicks then
          return 0
        end

        redis.call('DEL', KEYS[1])
        redis.call('INCRBY', KEYS[2], clicks)

        return clicks
        `,
        2,
        key,
        processingKey,
      );

      if (Number(clicks) > 0) {
        const existing = clickData.get(shortUrl);

        if (existing) {
          existing.clicks += Number(clicks);
        } else {
          clickData.set(shortUrl, {
            short_url: shortUrl,
            processing_key: processingKey,
            clicks: Number(clicks),
          });
        }
      }
    }

    // 3. Nothing to flush
    if (clickData.size === 0) {
      console.log("No click analytics to flush");
      return;
    }

    // 4. Prepare batch updates
    const bulkOperations = [...clickData.values()].map(
      ({ short_url, clicks }) => ({
        updateOne: {
          filter: { short_url },
          update: { $inc: { clicks } },
        },
      }),
    );

    // 5. Update MongoDB
    await urlSchema.bulkWrite(bulkOperations);

    // 6. Delete processing keys only after successful DB update
    for (const { processing_key } of clickData.values()) {
      await redis.del(processing_key);
    }

    console.log(`Analytics flushed successfully: ${clickData.size} URLs`);
  } catch (error) {
    console.error("Analytics flush failed:", error);
  }
};
