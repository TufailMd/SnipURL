import { nanoid } from "nanoid";
import config from "../config/config.js";
import jwt from "jsonwebtoken";
import { getCustomShortUrl } from "../dao/short_url.js";

export const generateNanoId = async (length) => {
  let id;
  while (true) {
    id = nanoid(length);
    const existingUrl = await getCustomShortUrl(id);
    if (!existingUrl) {
      break;
    }
  }
  return id;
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
