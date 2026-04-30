import { useEffect, useRef, useState } from "react";

type CapturedShot = {
  id: string;
  capturedAt: string;
  src: string;
};

const CAPTURE_INTERVAL_MS = 15_000;
const MAX_SHOTS = 12;
const INTERVAL_LABEL = "15 วินาที";

function App() {
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [status, setStatus] = useState("ยังไม่เริ่มแชร์จอ");
  const [isCapturing, setIsCapturing] = useState(false);
  const [error, setError] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);

  const stopCapture = () => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsCapturing(false);
    setStatus("หยุดแชร์จอแล้ว");
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (
      !video ||
      !canvas ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const src = canvas.toDataURL("image/png");
    const capturedAt = new Date().toLocaleString();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    setShots((prev) => [{ id, capturedAt, src }, ...prev].slice(0, MAX_SHOTS));
    setStatus(`จับภาพล่าสุดเมื่อ ${capturedAt}`);
  };

  const startCapture = async () => {
    try {
      setError("");
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      const [videoTrack] = stream.getVideoTracks();
      if (!videoTrack) {
        setError("ไม่พบ video track จากการแชร์จอ");
        return;
      }

      videoTrack.addEventListener("ended", () => {
        stopCapture();
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setIsCapturing(true);
      setStatus(`เริ่มแชร์จอแล้ว (จับภาพทุก ${INTERVAL_LABEL})`);
      captureFrame();

      intervalRef.current = window.setInterval(() => {
        captureFrame();
      }, CAPTURE_INTERVAL_MS);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "ไม่สามารถเริ่มแชร์จอได้";
      setError(message);
      setIsCapturing(false);
    }
  };

  useEffect(() => {
    return () => {
      stopCapture();
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 bg-zinc-50 px-4 py-10 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <h1 className="text-2xl font-semibold tracking-tight">
        Screen Capture (Discord-style)
      </h1>

      <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">{status}</p>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={isCapturing}
          onClick={startCapture}
          className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm transition hover:border-indigo-500 hover:text-indigo-700 active:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-indigo-400 dark:hover:text-indigo-300 dark:active:bg-zinc-700"
        >
          เลือกจอและเริ่มจับภาพ
        </button>
        <button
          type="button"
          disabled={!isCapturing}
          onClick={stopCapture}
          className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm transition hover:border-red-400 hover:text-red-700 active:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-red-400 dark:hover:text-red-300 dark:active:bg-zinc-700"
        >
          หยุดจับภาพ
        </button>
      </div>

      {error ? (
        <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-base font-semibold text-zinc-800 dark:text-zinc-200">
          {MAX_SHOTS} รูปล่าสุด (รูปละ {INTERVAL_LABEL})
        </h2>
        {shots.length === 0 ? (
          <p className="m-0 text-sm text-zinc-500 dark:text-zinc-500">
            ยังไม่มีภาพ
          </p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {shots.map((shot) => (
              <figure
                key={shot.id}
                className="m-0 rounded-xl bg-white p-2 shadow-md dark:bg-zinc-900"
              >
                <img
                  src={shot.src}
                  alt={`Screenshot ${shot.capturedAt}`}
                  className="block h-36 w-full rounded-lg object-cover"
                />
                <figcaption className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {shot.capturedAt}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      <video ref={videoRef} className="hidden" muted playsInline />
      <canvas ref={canvasRef} className="hidden" />
    </main>
  );
}

export default App;
