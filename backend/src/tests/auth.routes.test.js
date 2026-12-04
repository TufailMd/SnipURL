import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  registerUser: vi.fn(),
  loginUser: vi.fn(),
  refreshUserTokens: vi.fn(),
  logoutUser: vi.fn(),
  findUserById: vi.fn(),
  verifyToken: vi.fn(),
}));

vi.mock("../services/auth.service.js", () => ({
  registerUser: mocks.registerUser,
  loginUser: mocks.loginUser,
  refreshUserTokens: mocks.refreshUserTokens,
  logoutUser: mocks.logoutUser,
}));

vi.mock("../dao/user.dao.js", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    findUserById: mocks.findUserById,
  };
});

vi.mock("../utils/helper.js", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    verifyToken: mocks.verifyToken,
  };
});

import app from "../../app.js";

describe("Authentication API", () => {
  const user = {
    _id: "user123",
    username: "testuser",
    email: "test@example.com",
    avatar: "avatar.png",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should register a user and set refresh token cookie", async () => {
    mocks.registerUser.mockResolvedValue({
      user,
      accessToken: "access-token",
      refreshToken: "refresh-token",
    });

    const response = await request(app).post("/api/auth/register").send({
      username: "testuser",
      email: "test@example.com",
      password: "Password123",
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.accessToken).toBe("access-token");
    expect(response.body.user.email).toBe(user.email);
    expect(response.headers["set-cookie"][0]).toContain(
      "refreshToken=refresh-token",
    );
    expect(response.headers["set-cookie"][0]).toContain("HttpOnly");
  });

  it("should login a user and set refresh token cookie", async () => {
    mocks.loginUser.mockResolvedValue({
      user,
      accessToken: "access-token",
      refreshToken: "refresh-token",
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "test@example.com",
      password: "Password123",
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.accessToken).toBe("access-token");
    expect(response.headers["set-cookie"][0]).toContain(
      "refreshToken=refresh-token",
    );
  });

  it("should refresh access token and rotate refresh cookie", async () => {
    mocks.refreshUserTokens.mockResolvedValue({
      accessToken: "new-access-token",
      refreshToken: "new-refresh-token",
    });

    const response = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", "refreshToken=old-refresh-token");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.accessToken).toBe("new-access-token");
    expect(mocks.refreshUserTokens).toHaveBeenCalledWith("old-refresh-token");
    expect(response.headers["set-cookie"][0]).toContain(
      "refreshToken=new-refresh-token",
    );
  });

  it("should reject refresh when cookie is missing", async () => {
    const response = await request(app).post("/api/auth/refresh");

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Refresh token not found");
    expect(mocks.refreshUserTokens).not.toHaveBeenCalled();
  });

  it("should logout and clear refresh token cookie", async () => {
    mocks.logoutUser.mockResolvedValue(undefined);

    const response = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", "refreshToken=old-refresh-token");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(mocks.logoutUser).toHaveBeenCalledWith("old-refresh-token");
    expect(response.headers["set-cookie"][0]).toContain("refreshToken=;");
  });

  it("should allow an authenticated user to access /me", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "access",
    });
    mocks.findUserById.mockResolvedValue(user);

    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer valid-access-token");

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(user.email);
    expect(mocks.verifyToken).toHaveBeenCalledWith("valid-access-token");
    expect(mocks.findUserById).toHaveBeenCalledWith(user._id);
  });

  it("should reject /me when access token is missing", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Access token not found");
  });

  it("should reject a refresh token when accessing /me", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "refresh",
    });

    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer refresh-token");

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Invalid access token");
    expect(mocks.findUserById).not.toHaveBeenCalled();
  });
});
