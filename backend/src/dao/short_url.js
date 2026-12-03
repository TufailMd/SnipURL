import urlSchema from "../models/short_url.model.js";
import redis from "../config/redis.js";

const CACHE_TTL = 24 * 60 * 60; // 24 hours

const getCacheKey = (shortUrl) => `url:${shortUrl}`;

export const saveShortUrl = async (shortUrl, longUrl, userId) => {
  try {
    const newUrl = new urlSchema({
      full_url: longUrl,
      short_url: shortUrl,
    });

    if (userId) {
      newUrl.user = userId;
    }

    await newUrl.save();

    // Cache newly created URL
    try {
      await redis.set(getCacheKey(shortUrl), longUrl, "EX", CACHE_TTL);
    } catch (redisError) {
      console.error("Redis cache SET failed:", redisError.message);
    }

    return newUrl;
  } catch (error) {
    if (error.code === 11000) {
      const err = new Error("Short URL already exists");
      err.statusCode = 409;
      throw err;
    }

    throw error;
  }
};

export const getShortUrl = async (shortUrl) => {
  const cacheKey = getCacheKey(shortUrl);
  const clickKey = `analytics:clicks:${shortUrl}`;

  let fullUrl = null;

  // 1. Try Redis cache
  try {
    fullUrl = await redis.get(cacheKey);
  } catch (redisError) {
    console.error("Redis cache GET failed:", redisError.message);
  }

  // 2. Cache HIT
  if (fullUrl) {
    // console.log(`Redis HIT: ${shortUrl}`);
  } else {
    // 3. Cache MISS - fetch from MongoDB (read only)
    // console.log(`Redis MISS: ${shortUrl}`);

    const url = await urlSchema.findOne({
      short_url: shortUrl,
    });

    if (!url) {
      return null;
    }

    fullUrl = url.full_url;

    // 4. Store URL in Redis cache
    try {
      await redis.set(cacheKey, fullUrl, "EX", CACHE_TTL);
    } catch (redisError) {
      console.error("Redis cache SET failed:", redisError.message);
    }
  }

  // 5. Increment click counter in Redis
  try {
    const clicks = await redis.incr(clickKey);
    // console.log(`Redis click count for ${shortUrl}: ${clicks}`);
  } catch (redisError) {
    console.error("Redis click counter INCR failed:", redisError.message);
  }

  // 6. Return URL for redirect
  return {
    full_url: fullUrl,
  };
};

export const getCustomShortUrl = async (slug) => {
  return await urlSchema.findOne({ short_url: slug });
};

// Cache invalidation helper
export const invalidateShortUrlCache = async (shortUrl) => {
  try {
    await redis.del(getCacheKey(shortUrl));
    console.log(`Redis cache invalidated: ${shortUrl}`);
  } catch (redisError) {
    console.error("Redis cache invalidation failed:", redisError.message);
  }
};
