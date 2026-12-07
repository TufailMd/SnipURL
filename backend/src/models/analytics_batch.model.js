import mongoose from "mongoose";

const analyticsBatchSchema = new mongoose.Schema(
  {
    batchId: {
      type: String,
      required: true,
      unique: true,
    },
    shortUrl: {
      type: String,
      required: true,
    },
    clicks: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  {
    timestamps: true,
  },
);

const AnalyticsBatch = mongoose.model("AnalyticsBatch", analyticsBatchSchema);

export default AnalyticsBatch;
