import Redis from "ioredis";
import logger from "../utils/logger.js";

const redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: 2,
  enableOfflineQueue: true,

  retryStrategy(times) {
    const delay = Math.min(times * 200, 2000);

    logger.warn(
      { attempt: times, retryDelayMs: delay },
      "Redis reconnect scheduled",
    );

    return delay;
  },
});

redis.on("connect", () => {
  logger.info("Redis connection established");
});

redis.on("ready", () => {
  logger.info("Redis is ready");
});

redis.on("error", (error) => {
  logger.error({ err: error }, "Redis connection error");
});

redis.on("close", () => {
  logger.warn("Redis connection closed");
});

redis.on("reconnecting", () => {
  logger.warn("Redis reconnecting");
});

export default redis;
