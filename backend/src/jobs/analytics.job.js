import cron from "node-cron";
import { flushClickAnalytics } from "../services/analytics.service.js";
import logger from "../utils/logger.js";

const startAnalyticsJob = () => {
  let activeRun = null;

  const task = cron.schedule("* * * * *", async () => {
    if (activeRun) {
      logger.warn(
        "Previous analytics flush still running. Skipping this cycle.",
      );
      return;
    }

    activeRun = (async () => {
      try {
        logger.info("Running analytics flush job");
        await flushClickAnalytics();
      } catch (error) {
        logger.error({ err: error }, "Analytics flush job failed");
      } finally {
        activeRun = null;
      }
    })();

    await activeRun;
  });

  logger.info("Analytics flush job scheduled");

  return {
    stop: () => task.stop(),

    waitForIdle: async () => {
      if (activeRun) {
        await activeRun;
      }
    },
  };
};

export default startAnalyticsJob;
