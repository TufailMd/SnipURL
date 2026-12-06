import express from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import pinoHttp from "pino-http";

import logger from "./src/utils/logger.js";
import shortUrlRoute from "./src/routes/short_url.route.js";
import authRouter from "./src/routes/auth.routes.js";
import userRouter from "./src/routes/user.route.js";

import { redirectFromShortUrl } from "./src/controller/short_url.controller.js";
import errorHandler from "./src/utils/error.middleware.js";

dotenv.config();

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(
  pinoHttp({
    logger,

    customLogLevel: (req, res, error) => {
      if (error || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },

    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url.split("?")[0],
          remoteAddress: req.remoteAddress,
          remotePort: req.remotePort,
        };
      },

      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  }),
);

app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// Routes
app.use("/api/user/", userRouter);
app.use("/api/auth", authRouter);
app.use("/api/create", shortUrlRoute);

app.get("/:id", redirectFromShortUrl);

// Error handler
app.use(errorHandler);

export default app;
