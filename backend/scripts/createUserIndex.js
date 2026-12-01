import mongoose from "mongoose";
import dotenv from "dotenv";
import urlSchema from "../src/models/short_url.model.js";

dotenv.config();

const run = async () => {
  try {
    await mongoose.connect(process.env.ATLASDB_URL);

    const indexName = await urlSchema.collection.createIndex(
      { user: 1 },
      { name: "user_1" },
    );

    console.log("Index created:", indexName);

    const indexes = await urlSchema.collection.indexes();
    console.log("\nCurrent indexes:");
    console.log(indexes);
  } catch (error) {
    console.error("Error creating index:", error);
  } finally {
    await mongoose.disconnect();
  }
};

run();
