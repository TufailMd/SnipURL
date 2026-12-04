import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  generateNanoId: vi.fn(),
  verifyToken: vi.fn(),
  findUserById: vi.fn(),
  getShortUrl: vi.fn(),
  getCustomShortUrl: vi.fn(),
  saveShortUrl: vi.fn(),
  registerUser: vi.fn(),
  loginUser: vi.fn(),
  refreshUserTokens: vi.fn(),
  logoutUser: vi.fn(),
}));

vi.mock("../dao/short_url.js", () => ({
  getShortUrl: mocks.getShortUrl,
  getCustomShortUrl: mocks.getCustomShortUrl,
  saveShortUrl: mocks.saveShortUrl,
}));

vi.mock("../middleware/rateLimit.middleware.js", () => ({
  default: (req, res, next) => next(),
}));

vi.mock("../utils/helper.js", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    generateNanoId: mocks.generateNanoId,
    verifyToken: mocks.verifyToken,
  };
});

vi.mock("../dao/user.dao.js", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    findUserById: mocks.findUserById,
  };
});

vi.mock("../services/auth.service.js", () => ({
  registerUser: mocks.registerUser,
  loginUser: mocks.loginUser,
  refreshUserTokens: mocks.refreshUserTokens,
  logoutUser: mocks.logoutUser,
}));

import app from "../../app.js";

describe("Short URL API", () => {
  const user = {
    _id: "user123",
    username: "testuser",
    email: "test@example.com",
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.generateNanoId.mockReturnValue("guest123");
    mocks.saveShortUrl.mockResolvedValue({});
    mocks.getCustomShortUrl.mockResolvedValue(null);
  });

  it("should create a short URL for a guest user", async () => {
    const response = await request(app).post("/api/create").send({
      url: "https://example.com",
    });

    expect(response.status).toBe(200);
    expect(response.text).toContain("/guest123");

    expect(mocks.saveShortUrl).toHaveBeenCalledWith(
      "guest123",
      "https://example.com",
    );
  });

  it("should reject an invalid destination URL", async () => {
    const response = await request(app).post("/api/create").send({
      url: "not-a-valid-url",
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(mocks.saveShortUrl).not.toHaveBeenCalled();
  });

  it("should reject unsupported URL protocols", async () => {
    const response = await request(app).post("/api/create").send({
      url: "ftp://example.com/file",
    });

    expect(response.status).toBe(400);
    expect(mocks.saveShortUrl).not.toHaveBeenCalled();
  });

  it("should create a custom short URL for an authenticated user", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "access",
    });

    mocks.findUserById.mockResolvedValue(user);

    const response = await request(app)
      .post("/api/create")
      .set("Authorization", "Bearer valid-access-token")
      .send({
        url: "https://example.com",
        slug: "my-alias",
      });

    expect(response.status).toBe(200);
    expect(response.text).toContain("/my-alias");

    expect(mocks.getCustomShortUrl).toHaveBeenCalledWith("my-alias");

    expect(mocks.saveShortUrl).toHaveBeenCalledWith(
      "my-alias",
      "https://example.com",
      user._id,
    );
  });

  it("should reject a refresh token used for URL creation", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "refresh",
    });

    const response = await request(app)
      .post("/api/create")
      .set("Authorization", "Bearer refresh-token")
      .send({
        url: "https://example.com",
      });

    expect(response.status).toBe(401);
    expect(response.body.message).toBe("Invalid access token");
    expect(mocks.saveShortUrl).not.toHaveBeenCalled();
  });

  it("should reject an invalid custom alias", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "access",
    });

    mocks.findUserById.mockResolvedValue(user);

    const response = await request(app)
      .post("/api/create")
      .set("Authorization", "Bearer valid-access-token")
      .send({
        url: "https://example.com",
        slug: "ab",
      });

    expect(response.status).toBe(400);
    expect(mocks.saveShortUrl).not.toHaveBeenCalled();
  });

  it("should reject an already-existing custom alias", async () => {
    mocks.verifyToken.mockReturnValue({
      id: user._id,
      type: "access",
    });

    mocks.findUserById.mockResolvedValue(user);
    mocks.getCustomShortUrl.mockResolvedValue({
      short_url: "my-alias",
    });

    const response = await request(app)
      .post("/api/create")
      .set("Authorization", "Bearer valid-access-token")
      .send({
        url: "https://example.com",
        slug: "my-alias",
      });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Custom short URL already exists");
    expect(mocks.saveShortUrl).not.toHaveBeenCalled();
  });

  it("should redirect to the original URL", async () => {
    mocks.getShortUrl.mockResolvedValue({
      full_url: "https://example.com/destination",
    });

    const response = await request(app).get("/guest123");

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("https://example.com/destination");
    expect(mocks.getShortUrl).toHaveBeenCalledWith("guest123");
  });

  it("should return 404 for an unknown short URL", async () => {
    mocks.getShortUrl.mockResolvedValue(null);

    const response = await request(app).get("/unknown123");

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Short URL not found");
  });
});
