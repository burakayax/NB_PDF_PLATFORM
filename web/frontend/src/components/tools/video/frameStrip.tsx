/** Zaman çubuğunun içindeki kare şeridi: ayrı, görünmez bir oynatıcıdan sırayla küçük kareler alınır. */
import { useEffect, useState } from "react";

const COUNT = 12;

export function FrameStrip({ url, duration }: { url: string; duration: number }) {
  const [frames, setFrames] = useState<string[]>([]);
  useEffect(() => {
    setFrames([]);
    if (!duration) return;
    let alive = true;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const once = (name: string) =>
      new Promise<void>((done) => {
        const finish = () => {
          window.clearTimeout(timer);
          video.removeEventListener(name, finish);
          done();
        };
        const timer = window.setTimeout(finish, 3000);
        video.addEventListener(name, finish);
      });
    void (async () => {
      const ready = once("loadeddata");
      video.src = url;
      await ready;
      const canvas = document.createElement("canvas");
      canvas.height = 80;
      canvas.width = Math.max(40, Math.round((80 * video.videoWidth) / (video.videoHeight || 1)) || 142);
      const draw = canvas.getContext("2d");
      const got: string[] = [];
      for (let i = 0; i < COUNT && alive && draw; i++) {
        const seeked = once("seeked");
        video.currentTime = ((i + 0.5) / COUNT) * duration;
        await seeked;
        if (!alive) return;
        draw.drawImage(video, 0, 0, canvas.width, canvas.height);
        got.push(canvas.toDataURL("image/jpeg", 0.6));
        setFrames(got.slice());
      }
    })();
    return () => {
      alive = false;
      video.removeAttribute("src");
      video.load();
    };
  }, [url, duration]);

  return (
    <div className="nbs-strip" aria-hidden>
      {Array.from({ length: COUNT }, (_, i) => (
        <span key={i}>{frames[i] ? <img src={frames[i]} alt="" draggable={false} /> : null}</span>
      ))}
    </div>
  );
}
