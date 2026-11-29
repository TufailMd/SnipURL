import { rateLimit } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import redis from "../config/redis.js";

const createUrlLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 10, // Maximum 10 requests
  standardHeaders: "draft-8",
  legacyHeaders: false,

  store: new RedisStore({
    sendCommand: (command, ...args) => redis.call(command, ...args),
  }),

  message: {
    success: false,
    message: "Too many URL creation requests. Please try again later.",
  },
});

export default createUrlLimiter;
