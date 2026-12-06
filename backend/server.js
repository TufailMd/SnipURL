import dotenv from "dotenv";
import app from "./app.js";
import connectDB from "./src/config/db.config.js";
import startAnalyticsJob from "./src/jobs/analytics.job.js";
import logger from "./src/utils/logger.js";

dotenv.config();

const PORT = process.env.PORT || 3000;

const startServer = async () => {
  try {
    await connectDB();

    const server = app.listen(PORT, () => {
      logger.info({ port: PORT }, "SnipURL server started");
      startAnalyticsJob();
    });

    const shutdown = (signal) => {
      logger.info({ signal }, "Server shutdown initiated");

      server.close(() => {
        logger.info("HTTP server closed");
        process.exit(0);
      });
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  } catch (error) {
    logger.fatal({ err: error }, "Server startup failed");
    process.exit(1);
  }
};

startServer();
