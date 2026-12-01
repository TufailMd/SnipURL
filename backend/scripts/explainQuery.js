import mongoose from "mongoose";
import dotenv from "dotenv";
import userModel from "../src/models/user.model.js";

dotenv.config();

const run = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URL);

    const result = await userModel
      .findOne({
        $or: [{ username: "test-user" }, { email: "test@example.com" }],
      })
      .explain("executionStats");

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error);
  } finally {
    await mongoose.disconnect();
  }
};

run();
