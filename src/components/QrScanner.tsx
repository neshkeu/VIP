import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

// Skener QR koda kamerom telefona (zadnja kamera). Radi na Android-u i iPhone-u (jsQR),
// a gde postoji ugrađeni BarcodeDetector koristi njega (brži).
export function QrScanner({ onResult, paused }: { onResult: (text: string) => void; paused?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const fired = useRef(false);          // reaguj samo na prvi pogodak (isti QR u više kadrova)
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const Detector = (window as any).BarcodeDetector;
    const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;

    const tick = async () => {
      if (stopped) return;
      const video = videoRef.current, canvas = canvasRef.current;
      if (!pausedRef.current && video && canvas && video.readyState >= 2) {
        try {
          let text: string | null = null;
          if (detector) {
            const codes = await detector.detect(video);
            text = codes?.[0]?.rawValue ?? null;
          } else {
            const w = video.videoWidth, h = video.videoHeight;
            const scale = Math.min(1, 640 / Math.max(w, h));
            canvas.width = w * scale; canvas.height = h * scale;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              text = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
            }
          }
          if (text && !fired.current) { fired.current = true; onResult(text); return; }
        } catch { /* sledeći kadar */ }
      }
      raf = requestAnimationFrame(tick);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
        const video = videoRef.current!;
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        await video.play();
        raf = requestAnimationFrame(tick);
      } catch (e: any) {
        setError(e?.name === "NotAllowedError"
          ? "Kamera nije dozvoljena. Dozvoli pristup kameri u podešavanjima pregledača pa pokušaj ponovo."
          : "Kamera nije dostupna na ovom uređaju.");
      }
    })();

    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); };
  }, [onResult]);

  if (error) return <div className="rounded-2xl bg-red-500/10 text-red-300 p-4 text-sm text-center">{error}</div>;
  return (
    <div className="relative overflow-hidden rounded-2xl bg-black aspect-square">
      <video ref={videoRef} className="absolute inset-0 h-full w-full object-cover" muted playsInline />
      <div className="absolute inset-[15%] rounded-2xl border-4 border-yellow-400/80 pointer-events-none" />
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
