import redis from "../src/config/redis.js";

const testRedis = async () => {
  try {
    await redis.set("snipurl:test", "Redis is working");

    const value = await redis.get("snipurl:test");

    console.log("Redis test value:", value);

    await redis.del("snipurl:test");
  } catch (error) {
    console.error("Redis test failed:", error.message);
  } finally {
    await redis.quit();
  }
};

testRedis();
