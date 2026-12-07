import dotenv from "dotenv";
import mongoose from "mongoose";
import app from "./app.js";
import connectDB from "./src/config/db.config.js";
import startAnalyticsJob from "./src/jobs/analytics.job.js";
import redis from "./src/config/redis.js";
import logger from "./src/utils/logger.js";

dotenv.config();

const PORT = process.env.PORT || 3000;

let analyticsTask;
let isShuttingDown = false;

const startServer = async () => {
  try {
    await connectDB();

    const server = app.listen(PORT, () => {
      logger.info({ port: PORT }, "SnipURL server started");
      analyticsTask = startAnalyticsJob();
    });

    const shutdown = async (signal) => {
      if (isShuttingDown) {
        logger.warn("Shutdown already in progress");
        return;
      }

      isShuttingDown = true;

      logger.info({ signal }, "Server shutdown initiated");

      const shutdownTimeout = setTimeout(() => {
        logger.fatal("Graceful shutdown timed out. Forcing process exit.");
        process.exit(1);
      }, 10000);

      try {
        // 1. Stop scheduling new analytics flushes.
        analyticsTask?.stop();
        logger.info("Analytics job stopped");

        // 2. Stop accepting new HTTP connections.
        const serverClosed = new Promise((resolve, reject) => {
          server.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });

        const forceCloseTimer = setTimeout(() => {
          logger.warn(
            "Shutdown grace period expired. Closing remaining HTTP connections.",
          );
          server.closeAllConnections();
        }, 5000);

        try {
          await serverClosed;
        } finally {
          clearTimeout(forceCloseTimer);
        }

        logger.info("HTTP server closed");

        // 3. Wait for an active analytics flush.
        await analyticsTask?.waitForIdle();
        logger.info("Active analytics job completed");

        // 4. Disconnect MongoDB.
        await mongoose.disconnect();

        // 5. Disconnect Redis.
        if (redis.status === "ready") {
          await redis.quit();
        } else {
          redis.disconnect();
        }

        logger.info("Redis disconnected");
        logger.info("Graceful shutdown completed");

        clearTimeout(shutdownTimeout);
        process.exit(0);
      } catch (error) {
        clearTimeout(shutdownTimeout);
        logger.fatal({ err: error }, "Graceful shutdown failed");
        process.exit(1);
      }
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  } catch (error) {
    logger.fatal({ err: error }, "Server startup failed");
    process.exit(1);
  }
};

startServer();
