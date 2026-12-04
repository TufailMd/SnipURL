import dotenv from "dotenv";
import app from "./app.js";
import connectDB from "./src/config/db.config.js";
import startAnalyticsJob from "./src/jobs/analytics.job.js";

dotenv.config();

const PORT = process.env.PORT || 3000;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      startAnalyticsJob();
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();
