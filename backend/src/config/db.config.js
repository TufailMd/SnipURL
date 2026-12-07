import mongoose from "mongoose";
import config from "./config.js";
import logger from "../utils/logger.js";

const connection = mongoose.connection;

connection.on("connected", () => {
  logger.info("MongoDB connection established");
});

connection.on("disconnected", () => {
  logger.warn("MongoDB disconnected");
});

connection.on("reconnected", () => {
  logger.info("MongoDB reconnected");
});

connection.on("error", (error) => {
  logger.error({ err: error }, "MongoDB connection error");
});

const connectDB = async () => {
  try {
    await mongoose.connect(config.MONGO_URI);

    logger.info({ host: connection.host }, "MongoDB connected successfully");
  } catch (error) {
    logger.fatal({ err: error }, "MongoDB connection failed");

    process.exit(1);
  }
};

export default connectDB;
