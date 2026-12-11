/**
 * Yeniden kodlanan videoda anahtar kareler KAYNAKTAKİ anlara konur.
 *
 * Windows (ve bazı galeriler) kapak görüntüsünü anahtar karelerden seçer: aralık değişirse çıktı,
 * özgününden başka bir sahneyle görünür. Aynı anlar korununca kapak da aynı kalır.
 */
import { EncodedPacketSink, VideoSample, type InputVideoTrack } from "mediabunny";

/** Kaynak seyrekse (ekran kaydı gibi) ileri sarma bozulmasın diye en geç bu aralıkta bir anahtar kare. */
const MAX_GAP = 30;
/** Mediabunny'nin kendi 2 saniyelik kuralını devre dışı bırakır (yalnız ilk kare). */
export const NO_AUTO_KEYS = 1e9;

/** Kaynağın anahtar kare anları (saniye, ham zaman damgası). */
export async function keyTimes(v: InputVideoTrack): Promise<number[]> {
  const sink = new EncodedPacketSink(v);
  const out: number[] = [];
  let packet = await sink.getFirstKeyPacket({ metadataOnly: true });
  while (packet && out.length < 5000) {
    out.push(packet.timestamp);
    packet = await sink.getNextKeyPacket(packet, { metadataOnly: true });
  }
  return out;
}

/** Çıktı zamanı verilen kare anahtar olsun mu? Kareler zaman sırasıyla sorulmalıdır. */
export function keyPicker(times: number[]): (t: number) => { keyFrame?: boolean } {
  const list = times.filter((t) => t > 0.001).sort((a, b) => a - b);
  let next = 0;
  let last = 0;
  return (t) => {
    let key = t - last >= MAX_GAP;
    while (next < list.length && t >= list[next]! - 0.002) {
      next++;
      key = true;
    }
    if (key) last = t;
    return key ? { keyFrame: true } : {};
  };
}

export const withKey = (sample: VideoSample, options: { keyFrame?: boolean }) => {
  sample.setEncodeOptions(options);
  return sample;
};
