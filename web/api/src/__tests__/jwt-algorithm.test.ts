/**
 * JWT algoritma kilidi: yalnız HS256 kabul edilir ('none' veya HS512 gibi başka algoritmalar reddedilir).
 */
import jwt from "jsonwebtoken";
import { beforeAll, describe, expect, it } from "vitest";

const ACCESS_SECRET = "test-access-secret-must-be-32chars!!";

beforeAll(() => {
  process.env.JWT_ACCESS_SECRET = ACCESS_SECRET;
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret-must-be-32chars!";
  process.env.ACCESS_TOKEN_TTL_MINUTES = "15";
  process.env.REFRESH_TOKEN_TTL_DAYS = "7";
  process.env.DESKTOP_ACCESS_TOKEN_TTL_DAYS = "4";
  process.env.DATABASE_URL = "file:./test.db";
  process.env.NODE_ENV = "test";
});

describe("JWT algoritma kilidi", () => {
  it("HS256 ile imzalı erişim belirtecini kabul eder", async () => {
    const { verifyAccessToken } = await import("../lib/jwt.js");
    const token = jwt.sign({ sub: "u1", type: "access" }, ACCESS_SECRET, { algorithm: "HS256", expiresIn: 60 });
    expect(verifyAccessToken(token).type).toBe("access");
  });

  it("algoritması 'none' olan sahte belirteci reddeder", async () => {
    const { verifyAccessToken } = await import("../lib/jwt.js");
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(
      JSON.stringify({ sub: "u1", type: "access", exp: Math.floor(Date.now() / 1000) + 600 }),
    ).toString("base64url");
    expect(() => verifyAccessToken(`${header}.${body}.`)).toThrow();
  });

  it("HS512 ile imzalı belirteci reddeder", async () => {
    const { verifyAccessToken } = await import("../lib/jwt.js");
    const token = jwt.sign({ sub: "u1", type: "access" }, ACCESS_SECRET, { algorithm: "HS512", expiresIn: 60 });
    expect(() => verifyAccessToken(token)).toThrow();
  });
});
