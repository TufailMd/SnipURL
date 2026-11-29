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

  // 1. Try Redis first
  let cachedUrl = null;

  try {
    cachedUrl = await redis.get(cacheKey);
  } catch (redisError) {
    console.error("Redis GET failed:", redisError.message);
  }

  // 2. Cache HIT
  if (cachedUrl) {
    console.log(`Redis HIT: ${shortUrl}`);

    // Preserve current click-count behavior
    await urlSchema.updateOne({ short_url: shortUrl }, { $inc: { clicks: 1 } });

    return {
      full_url: cachedUrl,
    };
  }

  // 3. Cache MISS - MongoDB lookup and increment click count
  console.log(`Redis MISS: ${shortUrl}`);

  const url = await urlSchema.findOneAndUpdate(
    { short_url: shortUrl },
    { $inc: { clicks: 1 } },
    { new: true },
  );

  if (!url) {
    return null;
  }

  // 4. Populate Redis cache
  try {
    await redis.set(cacheKey, url.full_url, "EX", CACHE_TTL);
  } catch (redisError) {
    console.error("Redis cache SET failed:", redisError.message);
  }

  return url;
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
