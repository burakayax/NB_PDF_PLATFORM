import { describe, expect, it } from "vitest";
// @ts-expect-error tip dosyası olmayan içerik modülü
import { FOTO_EN_SLUGS as icerik } from "../blog/blogContentFoto.mjs";
// @ts-expect-error tip dosyası olmayan içerik modülü
import { FOTO_EN_SLUGS as tablo } from "../blog/blogSlugTables.mjs";

describe("fotoğraf yazılarının İngilizce adres tablosu", () => {
  it("içerik dosyasındaki adreslerle birebir aynıdır (yeni yazı tabloya da eklenmeli)", () => {
    expect(tablo).toEqual(icerik);
  });
});
