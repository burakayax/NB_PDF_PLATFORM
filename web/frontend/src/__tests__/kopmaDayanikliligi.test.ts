import { afterEach, describe, expect, it, vi } from "vitest";
import { MergeJobNotFoundError, waitForToolJob } from "../api";
import { connectionLostMessage } from "../lib/userFacingErrors";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const running = { id: "j", status: "running", percent: 10 };
const done = { id: "j", status: "completed", percent: 100, result_id: "r" };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.documentElement.lang = "tr";
});

describe("uzun işte kısa kopma", () => {
  it("anlık 502 işi başarısız saymaz, iş bitince sonuç gelir", async () => {
    const answers = [json(running), json({ detail: "x" }, 502), json(done)];
    vi.stubGlobal("fetch", vi.fn(async () => answers.shift()!));
    await expect(waitForToolJob("j", "t", { intervalMs: 1 })).resolves.toMatchObject({ result_id: "r" });
  });

  it("yetki reddi (403) ve kayıp iş (404) hemen bildirilir", async () => {
    const f = vi.fn(async () => json({ detail: "Yetkisiz" }, 403));
    vi.stubGlobal("fetch", f);
    await expect(waitForToolJob("j", "t", { intervalMs: 1 })).rejects.toThrow("Yetkisiz");
    expect(f).toHaveBeenCalledTimes(1);
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 404)));
    await expect(waitForToolJob("j", "t", { intervalMs: 1 })).rejects.toBeInstanceOf(MergeJobNotFoundError);
  });

  it("oturum anahtarı yenilenirken (401) yeni anahtarla sormaya devam eder", async () => {
    let token = "eski";
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      const h = new Headers(init?.headers).get("Authorization");
      if (h !== "Bearer yeni") {
        token = "yeni";
        return json({ detail: "Oturum gerekli" }, 401);
      }
      return json(done);
    });
    vi.stubGlobal("fetch", f);
    await expect(waitForToolJob("j", "eski", { intervalMs: 1, getAccessToken: () => token })).resolves.toMatchObject({ result_id: "r" });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("bir dakikadan uzun kesintide vazgeçer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "kapalı" }, 503)));
    const p = expect(waitForToolJob("j", "t")).rejects.toThrow("kapalı");
    await vi.advanceTimersByTimeAsync(70_000);
    await p;
  });
});

describe("bağlantı koptu metni", () => {
  it("sayfa dilinde ve teknik terimsiz", () => {
    document.documentElement.lang = "tr";
    expect(connectionLostMessage()).toMatch(/İnternet bağlantınızı/);
    document.documentElement.lang = "en";
    expect(connectionLostMessage()).toMatch(/internet connection/);
    expect(connectionLostMessage()).not.toMatch(/API|VITE|FastAPI/);
  });
});
