import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { AdminUserDetail } from "../api/admin";
import { UserToolUsage } from "../admin/users/UserToolUsage";

const base = { toolUsageEvents: [] } as unknown as AdminUserDetail;

describe("Kullanıcı detayı — araç kullanımı", () => {
  it("kayıt yoksa açıklayıcı not gösterir", () => {
    render(<UserToolUsage detail={base} />);
    expect(screen.getByText("Araç kullanım kaydı yok.")).toBeTruthy();
    expect(screen.getByText(/çerez\/ölçüm iznini/)).toBeTruthy();
  });

  it("sunucu, cihaz ve yapay zekâ kullanımını Türkçe adla ve hak türüyle listeler", () => {
    const detail = {
      toolUsageEvents: [
        { at: "2026-12-15T07:45:00.000Z", toolId: "merge-pdf", kind: "device", units: 0 },
        { at: "2026-12-15T07:44:00.000Z", toolId: "compress", kind: "server", units: 1, fileCount: 1, batch: false },
        { at: "2026-12-14T07:44:00.000Z", toolId: "batch-compress", kind: "server", units: 3, fileCount: 3, batch: true },
        { at: "2026-12-13T07:44:00.000Z", toolId: "summarize", kind: "ai", units: 1, aiStatus: "DONE" },
      ],
    } as unknown as AdminUserDetail;
    render(<UserToolUsage detail={detail} />);
    expect(screen.getAllByText("PDF birleştir").length).toBeGreaterThan(0);
    expect(screen.getByText("Cihazında işlendi")).toBeTruthy();
    expect(screen.getByText("Dosya sunucuya gitmedi; hak düşmedi")).toBeTruthy();
    expect(screen.getAllByText("Sunucuda işlendi").length).toBe(2);
    expect(screen.getByText("3 işlem hakkı düştü")).toBeTruthy();
    expect(screen.getByText("1 yapay zekâ hakkı düştü")).toBeTruthy();
    expect(screen.getAllByText(/Sıkıştır/).length).toBeGreaterThan(0);
  });
});
