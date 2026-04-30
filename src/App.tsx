import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";

type TitleDescription = {
  title: string;
  description: string;
};

type CapturedShot = {
  id: string;
  capturedAt: string;
  src: string;
  analysisStatus: "idle" | "loading" | "done" | "error";
  title?: string;
  description?: string;
  analysisError?: string;
};

type WgcFramePayload = {
  data_url: string;
};

type WgcErrorPayload = {
  message: string;
};

type WgcStartResponse = {
  captureIntervalSecs: number;
};

function formatIntervalSecs(secs: number): string {
  return secs === 1 ? "1 second" : `${secs} seconds`;
}

/** Tauri `invoke` often does not throw a standard `Error` — extract a message for the UI. */
function formatTauriInvokeError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error && err.message.length > 0) return err.message;
  if (err && typeof err === "object") {
    const o = err as Record<string, unknown>;
    if (typeof o.message === "string" && o.message.length > 0) return o.message;
    if (typeof o.error === "string") return o.error;
    if (o.error && typeof o.error === "object") {
      const e = o.error as Record<string, unknown>;
      if (typeof e.message === "string") return e.message;
    }
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

const MAX_SHOTS = 12;

function App() {
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [status, setStatus] = useState("Capture not started (WGC)");
  const [isCapturing, setIsCapturing] = useState(false);
  const [error, setError] = useState("");
  const [captureIntervalSecs, setCaptureIntervalSecs] = useState(30);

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
    setStatus("Capture stopped");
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

        setShots((prev) =>
          [
            {
              id,
              capturedAt,
              src,
              analysisStatus: "loading" as const,
            },
            ...prev,
          ].slice(0, MAX_SHOTS),
        );
        setStatus(
          `Last capture at ${capturedAt} — analyzing with Gemini…`,
        );

        void invoke<TitleDescription>("analyze_capture_frame", {
          imageBase64: src,
        })
          .then((td) => {
            setShots((prev) =>
              prev.map((s) =>
                s.id === id
                  ? {
                      ...s,
                      title: td.title,
                      description: td.description,
                      analysisStatus: "done",
                    }
                  : s,
              ),
            );
            setStatus(`Analysis done: ${td.title}`);
          })
          .catch((err: unknown) => {
            console.error("[analyze_capture_frame]", err);
            const msg = formatTauriInvokeError(err);
            setShots((prev) =>
              prev.map((s) =>
                s.id === id
                  ? { ...s, analysisStatus: "error", analysisError: msg }
                  : s,
              ),
            );
            setStatus("Image analysis failed (see message under the image)");
          });
      });

      unlistenErrRef.current = await listen<WgcErrorPayload>(
        "wgc-error",
        (ev) => {
          setError(ev.payload.message);
          void stopCapture();
        },
      );

      const { captureIntervalSecs: intervalSecs } =
        await invoke<WgcStartResponse>("wgc_start_capture");
      setCaptureIntervalSecs(intervalSecs);
      setIsCapturing(true);
      setStatus(
        `Using Windows Graphics Capture — one frame every ${formatIntervalSecs(intervalSecs)}, each analyzed with Gemini`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not start capture";
      setError(message);
      setIsCapturing(false);
      unlistenRef.current?.();
      unlistenRef.current = null;
      unlistenErrRef.current?.();
      unlistenErrRef.current = null;
    }
  };

  useEffect(() => {
    void invoke<number>("wgc_capture_interval_secs")
      .then(setCaptureIntervalSecs)
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      void stopCapture();
    };
  }, [stopCapture]);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 bg-zinc-50 px-4 py-10 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <h1 className="text-2xl font-semibold tracking-tight">
        Screen capture + analysis (WGC → Gemini)
      </h1>

      <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">{status}</p>

      <p className="m-0 text-xs text-zinc-500 dark:text-zinc-500">
        Setup: copy{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          .env.example
        </code>{" "}
        to{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">.env</code>{" "}
        at the project root and set{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          GEMINI_API_KEY
        </code>{" "}
        (the{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">.env</code>{" "}
        file is gitignored). Optional:{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          GEMINI_MODEL
        </code>{" "}
        (default{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          gemini-2.5-flash-lite
        </code>
        ). Optional:{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          WGC_CAPTURE_INTERVAL_SECS
        </code>{" "}
        (seconds between screenshots, default 30)
      </p>
      <p className="m-0 text-xs text-zinc-500 dark:text-zinc-500">
        Debugging: open DevTools (Console) when analysis fails — set{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          RUST_LOG=info
        </code>{" "}
        and run{" "}
        <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-800">
          npx tauri dev
        </code>{" "}
        in the same terminal to see Rust log lines.
      </p>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={isCapturing}
          onClick={() => void startCapture()}
          className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm transition hover:border-indigo-500 hover:text-indigo-700 active:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-indigo-400 dark:hover:text-indigo-300 dark:active:bg-zinc-700"
        >
          Pick display/window and start capture
        </button>
        <button
          type="button"
          disabled={!isCapturing}
          onClick={() => void stopCapture()}
          className="cursor-pointer rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm transition hover:border-red-400 hover:text-red-700 active:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-red-400 dark:hover:text-red-300 dark:active:bg-zinc-700"
        >
          Stop capture
        </button>
      </div>

      {error ? (
        <p className="m-0 text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="m-0 text-base font-semibold text-zinc-800 dark:text-zinc-200">
          Last {MAX_SHOTS} shots (one every{" "}
          {formatIntervalSecs(captureIntervalSecs)} + title / description)
        </h2>
        {shots.length === 0 ? (
          <p className="m-0 text-sm text-zinc-500 dark:text-zinc-500">
            No captures yet
          </p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
            {shots.map((shot) => (
              <figure
                key={shot.id}
                className="m-0 flex flex-col gap-2 rounded-xl bg-white p-2 shadow-md dark:bg-zinc-900"
              >
                <img
                  src={shot.src}
                  alt={shot.title ?? `Screenshot ${shot.capturedAt}`}
                  className="block h-36 w-full rounded-lg object-cover"
                />
                <figcaption className="text-xs text-zinc-500 dark:text-zinc-400">
                  {shot.capturedAt}
                </figcaption>
                {shot.analysisStatus === "loading" ? (
                  <p className="m-0 text-xs text-indigo-600 dark:text-indigo-400">
                    Analyzing with Gemini…
                  </p>
                ) : null}
                {shot.analysisStatus === "done" && shot.title ? (
                  <div className="flex flex-col gap-1 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                    <p className="m-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {shot.title}
                    </p>
                    <p className="m-0 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {shot.description}
                    </p>
                  </div>
                ) : null}
                {shot.analysisStatus === "error" ? (
                  <p className="m-0 whitespace-pre-wrap break-words text-xs text-red-600 dark:text-red-400">
                    {shot.analysisError?.trim()
                      ? shot.analysisError
                      : "Analysis failed (no details — check the console)"}
                  </p>
                ) : null}
              </figure>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
