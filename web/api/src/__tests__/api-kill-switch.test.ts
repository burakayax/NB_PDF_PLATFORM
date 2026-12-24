/**
 * Geliştirici API'si kill-switch'i: kapalıyken (varsayılan) /v1 hiçbir iş yapmaz.
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getSetting: vi.fn(), touched: vi.fn() }));
vi.mock("../lib/site-config.service.js", async (orig) => ({ ...(await orig<object>()), getSetting: h.getSetting }));
vi.mock("../lib/prisma.js", () => ({
  prisma: new Proxy({}, { get: () => new Proxy({}, { get: () => h.touched }) }),
}));
vi.mock("../modules/ai/ai.service.js", () => ({ isAiConfigured: () => true, isAiEnabledByFlag: async () => true }));

import { isApiEnabled, requireApiEnabled, requireApiEnabledForKeyCreation } from "../modules/v1/api-gate.middleware.js";
import { v1Router } from "../modules/v1/v1.routes.js";

async function server() {
  const app = express();
  app.use("/v1", requireApiEnabled, v1Router);
  const keys = express.Router();
  keys.post("/", requireApiEnabledForKeyCreation, (_q, r) => r.json({ created: true }));
  keys.get("/", (_q, r) => r.json({ listed: true }));
  keys.delete("/:id", (_q, r) => r.json({ revoked: true }));
  app.use("/api/api-keys", keys);
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  return { base, close: () => srv.close() };
}

const flags = (apiDisabled?: unknown) => ({ featureFlags: apiDisabled === undefined ? {} : { apiDisabled } });

describe("API kill-switch", () => {
  beforeEach(() => {
    h.getSetting.mockReset();
    h.touched.mockReset();
  });

  it("bayrak durumları: yalnız açıkça false → açık; yok/true/bozuk/hata → kapalı", async () => {
    h.getSetting.mockResolvedValue(flags(false));
    expect(await isApiEnabled()).toBe(true);
    for (const v of [flags(true), flags(), null, "x", { featureFlags: "x" }]) {
      h.getSetting.mockResolvedValue(v);
      expect(await isApiEnabled()).toBe(false);
    }
    h.getSetting.mockRejectedValue(new Error("db"));
    expect(await isApiEnabled()).toBe(false);
  });

  it("kapalıyken /v1/openapi.json, /me, yükleme: 404, hiçbir veritabanı işi yok", async () => {
    h.getSetting.mockResolvedValue(flags(true));
    const s = await server();
    for (const [m, path] of [["GET", "/v1/openapi.json"], ["GET", "/v1/me"], ["POST", "/v1/summarize"], ["POST", "/v1/translate"], ["GET", "/v1/bilinmeyen"]] as const) {
      const r = await fetch(s.base + path, { method: m, headers: { Authorization: "Bearer nb_live_x", "Content-Type": "application/json" }, body: m === "POST" ? "{" : undefined });
      expect(r.status, path).toBe(404);
      expect(await r.text()).toBe('{"error":"not_found"}');
    }
    expect(h.touched).not.toHaveBeenCalled();
    s.close();
  });

  it("bayrak okunamazsa kapalı kalır", async () => {
    h.getSetting.mockRejectedValue(new Error("db down"));
    const s = await server();
    expect((await fetch(s.base + "/v1/openapi.json")).status).toBe(404);
    s.close();
  });

  it("açıkken eskisi gibi: openapi.json döner, anahtarsız /me 401", async () => {
    h.getSetting.mockResolvedValue(flags(false));
    const s = await server();
    expect((await fetch(s.base + "/v1/openapi.json")).status).toBe(200);
    expect((await fetch(s.base + "/v1/me")).status).toBe(401);
    s.close();
  });

  it("anahtar oluşturma kapalıyken 503; liste ve iptal serbest", async () => {
    h.getSetting.mockResolvedValue(flags(true));
    const s = await server();
    const c = await fetch(s.base + "/api/api-keys", { method: "POST" });
    expect(c.status).toBe(503);
    expect((await c.json()).error).toBe("api_disabled");
    expect((await fetch(s.base + "/api/api-keys")).status).toBe(200);
    expect((await fetch(s.base + "/api/api-keys/1", { method: "DELETE" })).status).toBe(200);
    h.getSetting.mockResolvedValue(flags(false));
    expect((await fetch(s.base + "/api/api-keys", { method: "POST" })).status).toBe(200);
    s.close();
  });
});
