import mongoose from "mongoose";
import config from "./config.js";
import logger from "../utils/logger.js";

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(config.MONGO_URI);

    logger.info(
      { host: conn.connection.host },
      "MongoDB connected successfully",
    );
  } catch (error) {
    logger.fatal({ err: error }, "MongoDB connection failed");
    process.exit(1);
  }
};

export default connectDB;
