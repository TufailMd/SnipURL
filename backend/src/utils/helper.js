import { nanoid } from "nanoid";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import config from "../config/config.js";
import { getCustomShortUrl } from "../dao/short_url.js";

export const generateNanoId = async (length = 7) => {
  const MAX_ATTEMPTS = 5;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const id = nanoid(length);

    const existingUrl = await getCustomShortUrl(id);

    if (!existingUrl) {
      return id;
    }
  }

  throw new Error("Unable to generate a unique short URL. Please try again.");
};

export const signToken = (payload, expiresIn) => {
  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn,
  });
};

export const verifyToken = (token) => {
  return jwt.verify(token, config.JWT_SECRET);
};

export const createRefreshToken = (userId) => {
  return signToken(
    {
      id: userId,
      type: "refresh",
      jti: crypto.randomUUID(),
    },
    "7d",
  );
};
