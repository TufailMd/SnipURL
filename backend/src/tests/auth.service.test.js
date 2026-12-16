import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "node:crypto";

const mocks = vi.hoisted(() => ({
  hash: vi.fn(),
  compare: vi.fn(),
  create: vi.fn(),
  findOneAndDelete: vi.fn(),
  findUserByUsernameOrEmail: vi.fn(),
  findUserByEmail: vi.fn(),
  createUser: vi.fn(),
  findUserById: vi.fn(),
  signToken: vi.fn(),
  verifyToken: vi.fn(),
}));

vi.mock("bcryptjs", () => ({
  default: {
    hash: mocks.hash,
    compare: mocks.compare,
  },
}));

vi.mock("../models/session.model.js", () => ({
  default: {
    create: mocks.create,
    findOneAndDelete: mocks.findOneAndDelete,
  },
}));

vi.mock("../dao/user.dao.js", () => ({
  findUserByUsernameOrEmail: mocks.findUserByUsernameOrEmail,
  findUserByEmail: mocks.findUserByEmail,
  createUser: mocks.createUser,
  findUserById: mocks.findUserById,
}));

vi.mock("../utils/helper.js", () => ({
  signToken: mocks.signToken,
  verifyToken: mocks.verifyToken,
}));

import {
  registerUser,
  loginUser,
  refreshUserTokens,
  logoutUser,
} from "../services/auth.service.js";

describe("Authentication Service", () => {
  const user = {
    _id: "user123",
    username: "testuser",
    email: "test@example.com",
    password: "hashed-password",
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.signToken.mockImplementation((payload) =>
      payload.type === "refresh" ? `refresh-${payload.jti}` : "access-token",
    );

    mocks.create.mockResolvedValue({});
    mocks.hash.mockResolvedValue("hashed-password");
  });

  it("should create a user and refresh session during registration", async () => {
    mocks.findUserByUsernameOrEmail.mockResolvedValue(null);
    mocks.createUser.mockResolvedValue(user);

    const result = await registerUser({
      username: "testuser",
      email: "test@example.com",
      password: "password123",
    });

    expect(result.user).toEqual(user);
    expect(result.accessToken).toBe("access-token");
    expect(result.refreshToken).toMatch(/^refresh-/);

    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user: user._id,
        tokenHash: expect.any(String),
        expiresAt: expect.any(Date),
      }),
    );
  });

  it("should login and create a refresh session", async () => {
    mocks.findUserByEmail.mockResolvedValue(user);
    mocks.compare.mockResolvedValue(true);

    const result = await loginUser({
      email: "test@example.com",
      password: "password123",
    });

    expect(result.user).toEqual(user);
    expect(result.accessToken).toBe("access-token");
    expect(result.refreshToken).toMatch(/^refresh-/);
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("should rotate a valid refresh token", async () => {
    const oldToken = "old-refresh-token";

    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "refresh",
      jti: "old-jti",
    });

    mocks.findOneAndDelete.mockResolvedValue({
      _id: "session123",
    });

    mocks.findUserById.mockResolvedValue(user);

    const result = await refreshUserTokens(oldToken);

    expect(result.accessToken).toBe("access-token");
    expect(result.refreshToken).toMatch(/^refresh-/);

    expect(mocks.findOneAndDelete).toHaveBeenCalledWith({
      user: user._id,
      tokenHash: crypto.createHash("sha256").update(oldToken).digest("hex"),
      expiresAt: { $gt: expect.any(Date) },
    });

    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("should reject an already-used refresh token", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "refresh",
      jti: "old-jti",
    });

    mocks.findOneAndDelete.mockResolvedValue(null);

    await expect(refreshUserTokens("revoked-token")).rejects.toMatchObject({
      statusCode: 401,
      message: "Refresh token has been revoked or already used",
    });

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("should revoke a refresh session during logout", async () => {
    const token = "logout-refresh-token";

    mocks.findOneAndDelete.mockResolvedValue({});

    await logoutUser(token);

    expect(mocks.findOneAndDelete).toHaveBeenCalledWith({
      tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
    });
  });

  it("should reject login with an unknown email", async () => {
    mocks.findUserByEmail.mockResolvedValue(null);

    await expect(
      loginUser({
        email: "unknown@example.com",
        password: "password123",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password",
    });

    expect(mocks.compare).not.toHaveBeenCalled();
  });

  it("should reject login with an incorrect password", async () => {
    mocks.findUserByEmail.mockResolvedValue(user);
    mocks.compare.mockResolvedValue(false);

    await expect(
      loginUser({
        email: "test@example.com",
        password: "wrong-password",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password",
    });

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("should reject registration with an existing account", async () => {
    mocks.findUserByUsernameOrEmail.mockResolvedValue(user);

    await expect(
      registerUser({
        username: "testuser",
        email: "test@example.com",
        password: "password123",
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "Username or email already exists",
    });

    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it("should reject an invalid JWT during refresh", async () => {
    mocks.verifyToken.mockImplementation(() => {
      throw new Error("Invalid token");
    });

    await expect(refreshUserTokens("invalid-token")).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid or expired refresh token",
    });

    expect(mocks.findOneAndDelete).not.toHaveBeenCalled();
  });

  it("should reject an access token during refresh", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "access",
    });

    await expect(refreshUserTokens("access-token")).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid refresh token",
    });

    expect(mocks.findOneAndDelete).not.toHaveBeenCalled();
  });

  it("should handle logout without a token", async () => {
    await expect(logoutUser(undefined)).resolves.toBeUndefined();

    expect(mocks.findOneAndDelete).not.toHaveBeenCalled();
  });
});
