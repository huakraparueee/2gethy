import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";

type CapturedShot = {
  id: string;
  capturedAt: string;
  src: string;
};

type WgcFramePayload = {
  data_url: string;
};

type WgcErrorPayload = {
  message: string;
};

const CAPTURE_INTERVAL_LABEL = "15 วินาที";
const MAX_SHOTS = 12;

function App() {
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [status, setStatus] = useState("ยังไม่เริ่มจับภาพ (WGC)");
  const [isCapturing, setIsCapturing] = useState(false);
  const [error, setError] = useState("");

  const unlistenRef = useRef<UnlistenFn | null>(null);
  const unlistenErrRef = useRef<UnlistenFn | null>(null);

  const stopCapture = useCallback(async () => {
    try {
      await invoke("wgc_stop_capture");
    } catch {
      /* ignore */
    }
    unlistenRef.current?.();
    unlistenRef.current = null;
    unlistenErrRef.current?.();
    unlistenErrRef.current = null;
    setIsCapturing(false);
    setStatus("หยุดจับภาพแล้ว");
  }, []);

  const startCapture = async () => {
    try {
      setError("");
      unlistenRef.current?.();
      unlistenErrRef.current?.();

      unlistenRef.current = await listen<WgcFramePayload>("wgc-frame", (ev) => {
        const src = ev.payload.data_url;
        const capturedAt = new Date().toLocaleString();
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        setShots((prev) => [{ id, capturedAt, src }, ...prev].slice(0, MAX_SHOTS));
        setStatus(`จับภาพล่าสุดเมื่อ ${capturedAt}`);
      });

      unlistenErrRef.current = await listen<WgcErrorPayload>("wgc-error", (ev) => {
        setError(ev.payload.message);
        void stopCapture();
      });

      await invoke("wgc_start_capture");
      setIsCapturing(true);
      setStatus(
        `ใช้ Windows Graphics Capture — ส่งภาพทุก ${CAPTURE_INTERVAL_LABEL} (ไม่ใช้สตรีมจอของเบราว์เซอร์)`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "ไม่สามารถเริ่มจับภาพได้";
      setError(message);
      setIsCapturing(false);
      unlistenRef.current?.();
      unlistenRef.current = null;
      unlistenErrRef.current?.();
      unlistenErrRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      void stopCapture();
    };
  }, [stopCapture]);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 bg-zinc-50 px-4 py-10 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <h1 className="text-2xl font-semibold tracking-tight">
        จับภาพจอ (Windows Graphics Capture)
      </h1>

      <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">{status}</p>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={isCapturing}
          onClick={() => void startCapture()}
          className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm transition hover:border-indigo-500 hover:text-indigo-700 active:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-indigo-400 dark:hover:text-indigo-300 dark:active:bg-zinc-700"
        >
          เลือกจอ/หน้าต่างและเริ่มจับภาพ
        </button>
        <button
          type="button"
          disabled={!isCapturing}
          onClick={() => void stopCapture()}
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
          {MAX_SHOTS} รูปล่าสุด (รูปละ {CAPTURE_INTERVAL_LABEL})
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
    </main>
  );
}

export default App;
