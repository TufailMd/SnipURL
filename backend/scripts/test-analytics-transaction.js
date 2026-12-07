import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

import config from "../src/config/config.js";
import AnalyticsBatch from "../src/models/analytics_batch.model.js";

const run = async () => {
  try {
    await mongoose.connect(config.MONGO_URI);

    console.log("MongoDB connected");
    console.log(
      "Topology:",
      mongoose.connection.client.topology.description.type,
    );

    // Ensure the collection and unique indexes exist before the transaction.
    await AnalyticsBatch.init();

    const indexes = await AnalyticsBatch.collection.indexes();

    console.log(
      "AnalyticsBatch indexes:",
      indexes.map(({ name, key, unique }) => ({
        name,
        key,
        unique: Boolean(unique),
      })),
    );

    const batchId = `transaction-smoke-${randomUUID()}`;
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        await AnalyticsBatch.create(
          [
            {
              batchId,
              shortUrl: "__transaction_smoke_test__",
              clicks: 1,
            },
          ],
          { session },
        );

        // Remove the temporary record inside the same transaction.
        await AnalyticsBatch.deleteOne({ batchId }, { session });
      });

      console.log("MongoDB transaction smoke test PASSED");
    } finally {
      await session.endSession();
    }
  } catch (error) {
    console.error("Transaction smoke test FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();
