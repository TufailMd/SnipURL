import mongoose from "mongoose";
import redis from "./src/config/redis.js";
import express from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import pinoHttp from "pino-http";

import logger from "./src/utils/logger.js";
import shortUrlRoute from "./src/routes/short_url.route.js";
import authRouter from "./src/routes/auth.routes.js";
import userRouter from "./src/routes/user.route.js";

import { redirectFromShortUrl } from "./src/controller/short_url.controller.js";
import errorHandler from "./src/utils/error.middleware.js";

dotenv.config();

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(
  pinoHttp({
    logger,

    customLogLevel: (req, res, error) => {
      const path = req.url.split("?")[0];

      // Health-check failures are expected during dependency outages.
      if (path === "/health") {
        return res.statusCode >= 500 ? "warn" : "info";
      }

      if (error || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";

      return "info";
    },

    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url.split("?")[0],
          remoteAddress: req.remoteAddress,
          remotePort: req.remotePort,
        };
      },

      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  }),
);

app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// Health check
app.get("/health", async (req, res) => {
  const mongoHealthy = mongoose.connection.readyState === 1;
  let redisHealthy = false;
  let timeoutId;

  try {
    if (redis.status === "ready") {
      const result = await Promise.race([
        redis.ping(),
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(new Error("Redis health check timed out"));
          }, 2000);
        }),
      ]);

      redisHealthy = result === "PONG";
    }
  } catch (error) {
    logger.warn({ err: error }, "Redis health check failed");
  } finally {
    clearTimeout(timeoutId);
  }

  const isHealthy = mongoHealthy && redisHealthy;

  return res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "healthy" : "unhealthy",
    timestamp: new Date().toISOString(),
    services: {
      backend: "up",
      mongodb: mongoHealthy ? "up" : "down",
      redis: redisHealthy ? "up" : "down",
    },
  });
});

// Routes
app.use("/api/user/", userRouter);
app.use("/api/auth", authRouter);
app.use("/api/create", shortUrlRoute);

app.get("/:id", redirectFromShortUrl);

// Error handler
app.use(errorHandler);

export default app;
