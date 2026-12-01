import cron from "node-cron";
import { flushClickAnalytics } from "../services/analytics.service.js";

const startAnalyticsJob = () => {
  cron.schedule("* * * * *", async () => {
    console.log("Running analytics flush job...");

    await flushClickAnalytics();
  });

  console.log("Analytics flush job scheduled (every minute)");
};

export default startAnalyticsJob;
