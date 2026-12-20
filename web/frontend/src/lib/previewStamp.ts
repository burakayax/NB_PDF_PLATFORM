/**
 * Önizleme resminin üstüne sayfa boyunca tekrar eden yazı basar (ekran görüntüsü belge yerine kullanılamasın).
 * Yazı resmin içine işlenir; indirilen PDF'e dokunmaz.
 */
export async function stampPreview(image: Blob, text: string): Promise<Blob> {
  const bmp = await createImageBitmap(image);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const size = Math.round(canvas.width / 22);
  ctx.font = `bold ${size}px sans-serif`;
  ctx.fillStyle = "rgba(185, 28, 28, 0.38)";
  ctx.textBaseline = "middle";
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-Math.PI / 6);
  const stepX = ctx.measureText(text).width + size;
  const stepY = size * 2.4;
  const reach = Math.hypot(canvas.width, canvas.height) / 2;
  for (let row = 0, y = -reach; y <= reach; y += stepY, row++) {
    for (let x = -reach - (row % 2) * (stepX / 2); x <= reach; x += stepX) ctx.fillText(text, x, y);
  }
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("stamp"))), "image/jpeg", 0.9));
}
