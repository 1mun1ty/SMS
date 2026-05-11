"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Camera as CameraIcon,
  Loader2,
  MapPin,
  Maximize2,
  MoreVertical,
  Pin,
  Pencil,
  Power,
  RefreshCcw,
  Trash2,
  Zap,
  ZapOff,
} from "lucide-react";
import { toast } from "sonner";
import {
  absoluteMediaUrl,
  analyzeCameraFrame,
  analyzeWebcamFrame,
  buildCameraPreviewUrl,
  getCameraStreamStatus,
  heartbeatCamera,
  startCameraStream,
  stopCameraStream,
} from "@/lib/cameras";
import { captureUnknownIncident } from "@/lib/unknownIncidents";
import { scaleAnalysisToDisplay } from "@/lib/scaleAnalysisToDisplay";
import type {
  AnalyzeImageResponse,
  Camera,
  CameraStreamInfo,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { clearCanvas, drawTracker } from "./overlay";
import { SmoothTracker } from "./smoothTracker";
import type { FrameAnalysis } from "./detectionTypes";

// With server-side detection workers, /analyze-frame/ is a cache read (~1ms).
// Poll slightly faster than typical worker Hz (~18–22) so the SmoothTracker
// gets fresh targets without wasting bandwidth on idle backoff.
const MIN_INTERVAL_MS = 48;
const MAX_INTERVAL_MS = 2200;

// --- MJPEG / mobile IP-cam: auto-reconnect --------------------------------
const MJPEG_RETRY_BASE_MS = 2000;
const MJPEG_RETRY_MAX_MS = 32_000;
const ANALYZE_502_BUMP_AT = 3; // then refresh the <img> in case the phone app is back

interface Props {
  camera: Camera;
  showOverlay: boolean;
  onAnalysis: (frame: FrameAnalysis) => void;
  onMetrics?: (cameraId: number, metrics: CameraLiveMetrics) => void;
  /** Omit to hide “Remove camera” (e.g. teacher Live Monitor during class). */
  onRemove?: (camera: Camera) => void;
  onExpand: (camera: Camera) => void;
  onEdit?: (camera: Camera) => void;
  /** Surveillance control-room chrome (Live View page). */
  surveillance?: boolean;
  tileIndex?: number;
  viewMode?: "grid" | "list";
  pinned?: boolean;
  /**
   * When true, marks the feed element so Live Monitor can snapshot JPEGs for face-lecture
   * attendance (browser webcam / RTSP in-page video, or MJPEG img).
   */
  faceAttendanceCapture?: boolean;
}

export type CameraLiveMetrics = {
  status: LiveStatus;
  feedFps: number | null;
  detFps: number | null;
  latencyMs: number | null;
  captureMs: number | null;
  inferenceMs: number | null;
  totalMs: number | null;
  workerMaxHz: number | null;
};

type LiveStatus =
  | "idle"
  | "connecting"
  | "live"
  | "error";

export function CameraTile({
  camera,
  showOverlay,
  onAnalysis,
  onMetrics,
  onRemove,
  onExpand,
  onEdit,
  surveillance = false,
  tileIndex = 0,
  viewMode = "grid",
  pinned = false,
  faceAttendanceCapture = false,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hlsRef = useRef<{ destroy(): void } | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const loopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef(MIN_INTERVAL_MS);
  const busyRef = useRef(false);
  const cancelledRef = useRef(false);
  const stoppedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const consecutive502Ref = useRef(0);
  // Smooth tracker + animation loop refs
  const trackerRef = useRef<SmoothTracker>(new SmoothTracker());
  const rafRef = useRef<number | null>(null);
  const naturalSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const webcamDetCounterRef = useRef(0);
  const onAnalysisRef = useRef(onAnalysis);
  const analyzeRef = useRef<(() => Promise<void>) | null>(null);
  const detFpsPrevRef = useRef<{ t: number; n: number } | null>(null);
  const statusRef = useRef<LiveStatus>("idle");
  const lastSentMetricsRef = useRef<string>("");
  const lastUnknownCaptureRef = useRef(0);

  useEffect(() => {
    onAnalysisRef.current = onAnalysis;
  }, [onAnalysis]);

  const [status, setStatus] = useState<LiveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [detEnabled, setDetEnabled] = useState(camera.detection_enabled);
  const [streamInfo, setStreamInfo] = useState<CameraStreamInfo | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [lastFrameAt, setLastFrameAt] = useState<number | null>(null);
  const [feedFps, setFeedFps] = useState<number | null>(null);
  const [detFps, setDetFps] = useState<number | null>(null);
  const [captureMs, setCaptureMs] = useState<number | null>(null);
  const [inferMs, setInferMs] = useState<number | null>(null);
  const [totalMs, setTotalMs] = useState<number | null>(null);
  const [workerMaxHz, setWorkerMaxHz] = useState<number | null>(null);
  const [snapshotTick, setSnapshotTick] = useState(0);
  /** Bumped to force a new HTTP connection to the phone (cache-bust + remount). */
  const [reconnectBust, setReconnectBust] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [clockStr, setClockStr] = useState("");
  /** Worker-backed streams: sustained person-box overlap (not violence detection). */
  const [contactAlert, setContactAlert] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (evt: MouseEvent | TouchEvent) => {
      const target = evt.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (menuBtnRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("touchstart", onDocDown, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("touchstart", onDocDown, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!surveillance) return;
    const tick = () => {
      const d = new Date();
      setClockStr(
        d.toLocaleTimeString(undefined, {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [surveillance]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const isWebcam = camera.source_type === "webcam";
  const isMjpeg = camera.source_type === "mjpeg";
  const isSnapshot = camera.source_type === "snapshot";
  const isRtsp = camera.source_type === "rtsp";

  useEffect(() => {
    if (stopped || status !== "live") setContactAlert(false);
  }, [stopped, status]);

  // Phone / NVR streams: heavier overlay smoothing; webcam keeps snappier tuning.
  useEffect(() => {
    trackerRef.current.setProfile(isWebcam ? "webcam" : "remote");
  }, [isWebcam]);

  // Push metrics up to the parent panel (lightweight, best-effort).
  useEffect(() => {
    if (!onMetrics) return;
    const normalized: CameraLiveMetrics = {
      status,
      feedFps: feedFps != null ? Math.round(feedFps * 10) / 10 : null,
      detFps: detFps != null ? Math.round(detFps * 10) / 10 : null,
      latencyMs: latency != null ? Math.round(latency) : null,
      captureMs: captureMs != null ? Math.round(captureMs) : null,
      inferenceMs: inferMs != null ? Math.round(inferMs) : null,
      totalMs: totalMs != null ? Math.round(totalMs) : null,
      workerMaxHz,
    };
    const key = JSON.stringify(normalized);
    if (key === lastSentMetricsRef.current) return;
    lastSentMetricsRef.current = key;
    onMetrics(camera.id, normalized);
  }, [
    onMetrics,
    camera.id,
    status,
    feedFps,
    detFps,
    latency,
    captureMs,
    inferMs,
    totalMs,
    workerMaxHz,
  ]);

  // Estimate feed FPS for video sources (webcam + RTSP/HLS).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!(isWebcam || isRtsp)) return;

    let raf = 0;
    const times: number[] = [];
    let lastEmit = 0;
    const sample = () => {
      const now = performance.now();
      times.push(now);
      while (times.length > 30) times.shift();
      if (times.length >= 10) {
        const dt = times[times.length - 1] - times[0];
        if (dt > 0 && now - lastEmit > 250) {
          lastEmit = now;
          setFeedFps(((times.length - 1) * 1000) / dt);
        }
      }
      raf = requestAnimationFrame(sample);
    };
    raf = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(raf);
  }, [isWebcam, isRtsp]);

  useEffect(() => {
    stoppedRef.current = stopped;
  }, [stopped]);

  const clearAutoReconnect = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  /** Busts the <img> URL, clears errors, restarts a fresh HTTP connection. */
  const hardReconnectFeed = useCallback(() => {
    clearAutoReconnect();
    reconnectAttemptRef.current = 0;
    consecutive502Ref.current = 0;
    setError(null);
    setStatus("connecting");
    setReconnectBust((k) => k + 1);
  }, [clearAutoReconnect]);

  const onIpFeedImageLoad = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reconnectAttemptRef.current = 0;
    consecutive502Ref.current = 0;
    setError(null);
    setStatus("live");

    // Estimate rendered feed FPS from image arrival times (MJPEG/snapshot).
    const now = performance.now();
    const win = (onIpFeedImageLoad as unknown as { _t?: number[] })._t ?? [];
    win.push(now);
    while (win.length > 25) win.shift();
    (onIpFeedImageLoad as unknown as { _t?: number[] })._t = win;
    if (win.length >= 5) {
      const dt = win[win.length - 1] - win[0];
      if (dt > 0) {
        const fps = (win.length - 1) * (1000 / dt);
        const last = (onIpFeedImageLoad as unknown as { _fps?: number })._fps;
        // Update only when meaningfully different to avoid render loops.
        if (last == null || Math.abs(last - fps) > 0.2) {
          (onIpFeedImageLoad as unknown as { _fps?: number })._fps = fps;
          setFeedFps(fps);
        }
      }
    }
  }, []);

  const onIpFeedImageError = useCallback(() => {
    if (cancelledRef.current || stoppedRef.current) return;
    if (statusRef.current === "error") return;
    setStatus("error");
    if (isMjpeg) {
      setError(
        `${buildMjpegErrorHint(camera.url)} Auto-reconnect is on (the IP Webcam app must be running on the phone).`,
      );
    } else {
      setError("Snapshot camera unreachable. Auto-reconnect is on.");
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
    }
    reconnectAttemptRef.current += 1;
    const attempt = reconnectAttemptRef.current;
    const delay = Math.min(
      MJPEG_RETRY_MAX_MS,
      MJPEG_RETRY_BASE_MS * Math.pow(2, attempt - 1),
    );
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      if (cancelledRef.current || stoppedRef.current) return;
      setError(null);
      setStatus("connecting");
      setReconnectBust((k) => k + 1);
    }, delay);
  }, [isMjpeg, camera.url]);

  /* ----------------------------- bring the feed up ---------------- */

  useEffect(() => {
    cancelledRef.current = false;

    if (stopped) {
      return () => {
        cancelledRef.current = true;
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
      };
    }

    if (isMjpeg || isSnapshot) {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      reconnectAttemptRef.current = 0;
      consecutive502Ref.current = 0;
      setReconnectBust(0);
    }

    if (isWebcam) {
      void connectWebcam();
    } else if (isRtsp) {
      void connectHls();
    } else if (isMjpeg) {
      setStatus("connecting");
      // <img> + reconnectBust handles a fresh connection.
    } else if (isSnapshot) {
      setStatus("connecting");
      const id = window.setInterval(() => setSnapshotTick((t) => t + 1), 850);
      return () => {
        cancelledRef.current = true;
        window.clearInterval(id);
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        teardown();
      };
    }

    return () => {
      cancelledRef.current = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera.id, camera.source_type, camera.url, stopped]);

  function teardown() {
    if (loopTimer.current) {
      clearTimeout(loopTimer.current);
      loopTimer.current = null;
    }
    if (heartbeatRef.current) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        /* noop */
      }
      hlsRef.current = null;
    }
    if (overlayRef.current) clearCanvas(overlayRef.current);
  }

  async function connectWebcam() {
    try {
      setStatus("connecting");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720 },
        audio: false,
      });
      if (cancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await safePlay(video);
      }
      if (cancelledRef.current) return;
      setStatus("live");
      setError(null);
    } catch (err) {
      if (cancelledRef.current) return;
      console.error(err);
      setStatus("error");
      setError("Camera permission denied or unavailable.");
    }
  }

  async function connectHls() {
    try {
      setStatus("connecting");
      const start = await startCameraStream(camera.id);
      setStreamInfo(start);
      if (start.status === "error") {
        setStatus("error");
        setError(start.detail ?? "Failed to start stream.");
        return;
      }
      // poll until "running" or for up to ~12s
      let info: CameraStreamInfo = start;
      for (let i = 0; i < 12 && info.status !== "running"; i++) {
        await new Promise((r) => setTimeout(r, 1200));
        if (cancelledRef.current) return;
        info = await getCameraStreamStatus(camera.id);
        setStreamInfo(info);
        if (info.status === "error") {
          setStatus("error");
          setError(info.detail ?? "Failed to start stream.");
          return;
        }
      }

      const video = videoRef.current;
      const url = info.hls_url ? absoluteMediaUrl(info.hls_url) : "";
      if (!video || !url) {
        setStatus("error");
        setError("No HLS URL available.");
        return;
      }

      const Hls = (await import("hls.js")).default;
      if (Hls.isSupported()) {
        const hls = new Hls({
          lowLatencyMode: true,
          enableWorker: true,
          // Keep playback closer to the live edge (smoother / lower delay than defaults).
          maxBufferLength: 14,
          maxMaxBufferLength: 24,
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 12,
          liveDurationInfinity: true,
          capLevelToPlayerSize: true,
        });
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!cancelledRef.current) {
            void safePlay(video);
            setStatus("live");
            setError(null);
          }
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            console.error("hls error", data);
            setStatus("error");
            setError(`HLS error: ${data.details}`);
          }
        });
        hlsRef.current = hls;
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
        await safePlay(video);
        if (!cancelledRef.current) setStatus("live");
      } else {
        setStatus("error");
        setError("Browser does not support HLS playback.");
        return;
      }

      heartbeatRef.current = window.setInterval(() => {
        void heartbeatCamera(camera.id);
      }, 30_000);
    } catch (err) {
      console.error(err);
      setStatus("error");
      setError("Failed to start RTSP stream.");
    }
  }

  /* ----------------------------- detection loop ---------------------- */

  const adapt = useCallback((latencyMs: number, ok: boolean) => {
    if (!ok) {
      intervalRef.current = Math.min(
        MAX_INTERVAL_MS,
        intervalRef.current * 2,
      );
      return;
    }
    // Tight coupling to server latency — gentler multiplier avoids overlay lag.
    const target = Math.min(
      MAX_INTERVAL_MS,
      Math.max(MIN_INTERVAL_MS, latencyMs * 1.06),
    );
    intervalRef.current =
      intervalRef.current * 0.55 + target * 0.45;
  }, []);

  const analyze = useCallback(async () => {
    if (busyRef.current) return;
    if (status !== "live") return;
    busyRef.current = true;
    setAnalyzing(true);
    setContactAlert(false);
    const t0 = performance.now();
    try {
      let result: AnalyzeImageResponse;
      let naturalWidth = 0;
      let naturalHeight = 0;

      if (isWebcam) {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        const canvas = workCanvasRef.current ?? document.createElement("canvas");
        workCanvasRef.current = canvas;
        // Downscale webcam frames for faster "real-time" loop.
        // This dramatically reduces upload + server inference time.
        const maxW = 640;
        const scale = Math.min(1, maxW / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((res) =>
          canvas.toBlob(res, "image/jpeg", 0.65),
        );
        if (!blob) return;
        result = await analyzeWebcamFrame(blob, {
          camera_id: camera.id,
          match_faces: true,
        });
        // Overlay coords are relative to what we send for analysis.
        naturalWidth = canvas.width;
        naturalHeight = canvas.height;

        // Provide a stable "detection FPS" signal for webcam too.
        webcamDetCounterRef.current += 1;
        const prod = Date.now();
        const fn = webcamDetCounterRef.current;
        const prev = detFpsPrevRef.current;
        detFpsPrevRef.current = { t: prod, n: fn };
        if (prev && prod > prev.t && fn > prev.n) {
          const fps = ((fn - prev.n) * 1000) / (prod - prev.t);
          setDetFps(fps);
        }
      } else {
        result = await analyzeCameraFrame(camera.id, { match_faces: true });
        // `0 ?? 1280` is 0 in JS — warm-up and errors send 0×0, which would skip drawing.
        const fw0 = result.frame_width;
        const fh0 = result.frame_height;
        naturalWidth = fw0 && fw0 > 0 ? fw0 : 1280;
        naturalHeight = fh0 && fh0 > 0 ? fh0 : 720;
        if (result.warming_up) {
          const latencyMs = performance.now() - t0;
          setLatency(latencyMs);
          adapt(latencyMs, true);
          busyRef.current = false;
          setAnalyzing(false);
          return;
        }
        // Map server-side pixel coords to the *displayed* bitmap (IP cam MJPEG
        // often decodes at a different size than the OpenCV frame the API used).
        if (isMjpeg || isSnapshot) {
          const img = imgRef.current;
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            const sw = fw0 && fw0 > 0 ? fw0 : naturalWidth;
            const sh = fh0 && fh0 > 0 ? fh0 : naturalHeight;
            result = scaleAnalysisToDisplay(
              result,
              sw,
              sh,
              img.naturalWidth,
              img.naturalHeight,
            );
            naturalWidth = img.naturalWidth;
            naturalHeight = img.naturalHeight;
          }
        } else if (isRtsp) {
          const vid = videoRef.current;
          if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
            const sw = fw0 && fw0 > 0 ? fw0 : naturalWidth;
            const sh = fh0 && fh0 > 0 ? fh0 : naturalHeight;
            result = scaleAnalysisToDisplay(
              result,
              sw,
              sh,
              vid.videoWidth,
              vid.videoHeight,
            );
            naturalWidth = vid.videoWidth;
            naturalHeight = vid.videoHeight;
          }
        }
      }

      const latencyMs = performance.now() - t0;
      setLatency(latencyMs);
      setLastFrameAt(Date.now());
      adapt(latencyMs, true);
      consecutive502Ref.current = 0;

      // Backend-side timings (server capture + inference). Helps explain lag.
      if (!isWebcam) {
        setCaptureMs(
          typeof result.capture_ms === "number" ? result.capture_ms : null,
        );
        setInferMs(
          typeof result.inference_ms === "number" ? result.inference_ms : null,
        );
        setTotalMs(typeof result.total_ms === "number" ? result.total_ms : null);
        setWorkerMaxHz(
          typeof result.worker_max_hz === "number" ? result.worker_max_hz : null,
        );
      } else {
        setCaptureMs(null);
        setInferMs(null);
        setTotalMs(null);
        setWorkerMaxHz(null);
      }

      // Detection FPS (based on worker-produced timestamps + frame numbers).
      const prod =
        typeof result.produced_at_ms === "number" ? result.produced_at_ms : null;
      const fn =
        typeof (result as { frame_number?: number }).frame_number === "number"
          ? (result as { frame_number: number }).frame_number
          : null;
      if (prod && fn) {
        const prev = detFpsPrevRef.current;
        detFpsPrevRef.current = { t: prod, n: fn };
        if (prev && prod > prev.t && fn > prev.n) {
          const fps = ((fn - prev.n) * 1000) / (prod - prev.t);
          setDetFps(fps);
        }
      }

      naturalSizeRef.current = { w: naturalWidth, h: naturalHeight };
      trackerRef.current.setClipSize(naturalWidth, naturalHeight);
      trackerRef.current.ingest(result);

      onAnalysisRef.current({
        cameraId: camera.id,
        cameraName: camera.name,
        data: result,
        naturalWidth,
        naturalHeight,
        latencyMs,
      });

      setContactAlert(Boolean(result.contact_alert));

      // Unknown-only: capture a higher-quality snapshot and persist a report.
      // Throttled per-tile to avoid spamming.
      const faces2 = result.faces ?? [];
      const matches2 = result.matches ?? [];
      const bodies2 = result.bodies ?? [];
      const LOW_MATCH_IS_UNKNOWN = 0.25;
      const hasUnmatchedFace2 = faces2.some((_, i) => {
        const m = matches2[i];
        if (!m?.user) return true;
        const score = typeof m.score === "number" ? m.score : null;
        return score !== null && score < LOW_MATCH_IS_UNKNOWN;
      });
      const hasUnknown2 = hasUnmatchedFace2 || bodies2.length > 0;
      if (hasUnknown2) {
        const now2 = Date.now();
        if (now2 - lastUnknownCaptureRef.current > 12_000) {
          lastUnknownCaptureRef.current = now2;
          try {
            if (isWebcam) {
              // Second pass: larger frame + higher JPEG quality.
              const video2 = videoRef.current;
              if (video2 && video2.videoWidth) {
                const capCanvas = document.createElement("canvas");
                const maxW2 = 1280;
                const scale2 = Math.min(1, maxW2 / video2.videoWidth);
                capCanvas.width = Math.round(video2.videoWidth * scale2);
                capCanvas.height = Math.round(video2.videoHeight * scale2);
                const ctx2 = capCanvas.getContext("2d");
                if (ctx2) {
                  ctx2.drawImage(video2, 0, 0, capCanvas.width, capCanvas.height);
                  const blob2 = await new Promise<Blob | null>((res) =>
                    capCanvas.toBlob(res, "image/jpeg", 0.9),
                  );
                  if (blob2) {
                    await captureUnknownIncident({ image: blob2, camera });
                  }
                }
              }
            } else if (camera.source_type === "snapshot") {
              // Snapshot cameras: fetch a fresh JPEG from the backend proxy, then upload it.
              const u = buildCameraPreviewUrl(camera.id, "snapshot", Date.now(), Date.now());
              if (u) {
                const r = await fetch(u, { cache: "no-store" });
                const b = await r.blob();
                if (b && b.size > 0) {
                  await captureUnknownIncident({ image: b, camera });
                }
              }
            }
          } catch {
            // Best-effort; do not toast in the hot path.
          }
        }
      }
    } catch (err) {
      const e = err as {
        code?: string;
        message?: string;
        name?: string;
        response?: { status?: number; data?: { detail?: string } };
      };
      const detail = e?.response?.data?.detail;
      adapt(0, false);
      const status = e?.response?.status;
      if (status === 503) {
        toast.error(detail ?? "ML pipeline not ready on the server.");
        setDetEnabled(false);
        consecutive502Ref.current = 0;
      } else if (status === 502) {
        if (isMjpeg || isSnapshot) {
          const n = consecutive502Ref.current + 1;
          consecutive502Ref.current = n;
          if (n >= ANALYZE_502_BUMP_AT) {
            consecutive502Ref.current = 0;
            setError("Server could not read the phone camera. Refreshing the feed…");
            setStatus("connecting");
            setReconnectBust((k) => k + 1);
          } else {
            setError(
              detail ??
                "IP camera app may be off or unreachable. Will keep trying…",
            );
          }
        } else {
          setError(detail ?? "Camera unreachable.");
        }
      } else if (!status) {
        // Network-level failure (timeout, "Failed to fetch", offline).
        // Don't toast/log — this is expected when a camera URL is wrong
        // or the device is offline. Just surface a soft status on the tile.
        setError("Backend or camera unreachable. Will retry…");
      }
    } finally {
      busyRef.current = false;
      setAnalyzing(false);
    }
  }, [
    adapt,
    camera.id,
    camera.name,
    isWebcam,
    isMjpeg,
    isSnapshot,
    isRtsp,
    status,
  ]);

  useEffect(() => {
    analyzeRef.current = analyze;
  }, [analyze]);

  useEffect(() => {
    if (status === "live") {
      intervalRef.current = MIN_INTERVAL_MS;
    }
  }, [status]);

  // schedule loop
  useEffect(() => {
    if (status !== "live" || !detEnabled) {
      if (loopTimer.current) {
        clearTimeout(loopTimer.current);
        loopTimer.current = null;
      }
      if (overlayRef.current && !showOverlay) clearCanvas(overlayRef.current);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await analyzeRef.current?.();
      if (cancelled) return;
      loopTimer.current = setTimeout(tick, intervalRef.current);
    };
    tick();
    return () => {
      cancelled = true;
      if (loopTimer.current) {
        clearTimeout(loopTimer.current);
        loopTimer.current = null;
      }
    };
  }, [status, detEnabled, showOverlay]);

  // re-paint overlay when toggled
  useEffect(() => {
    if (overlayRef.current && !showOverlay) clearCanvas(overlayRef.current);
  }, [showOverlay]);

  // Per-frame render loop — steps the tracker and redraws the canvas
  // ~60 fps so smoothed boxes glide between detection results.
  useEffect(() => {
    if (stopped || status === "idle" || status === "error") {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      trackerRef.current.clear();
      if (overlayRef.current) clearCanvas(overlayRef.current);
      return;
    }
    const tick = () => {
      const tracker = trackerRef.current;
      let { w, h } = naturalSizeRef.current;
      // If we haven't analyzed yet, fall back to the media element's natural size
      // so the overlay canvas can still render correctly once detections arrive.
      if (w <= 0 || h <= 0) {
        if (isMjpeg || isSnapshot) {
          const img = imgRef.current;
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            w = img.naturalWidth;
            h = img.naturalHeight;
            naturalSizeRef.current = { w, h };
          }
        } else {
          const vid = videoRef.current;
          if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
            w = vid.videoWidth;
            h = vid.videoHeight;
            naturalSizeRef.current = { w, h };
          }
        }
      }
      if (w > 0 && h > 0) {
        tracker.setClipSize(w, h);
      }
      tracker.step();
      const canvas = overlayRef.current;
      if (canvas && showOverlay && w > 0 && h > 0) {
        drawTracker(canvas, tracker, w, h);
      } else if (canvas) {
        clearCanvas(canvas);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [stopped, status, showOverlay, isMjpeg, isSnapshot]);

  /* ----------------------------- stop / start ------------------------- */

  const handleStop = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reconnectAttemptRef.current = 0;
    consecutive502Ref.current = 0;
    teardown();
    setStopped(true);
    setStatus("idle");
    setError(null);
    setLatency(null);
    setStreamInfo(null);
    trackerRef.current.clear();
    if (overlayRef.current) clearCanvas(overlayRef.current);
    // best-effort: tell the backend to stop transcoding RTSP
    if (isRtsp) {
      void stopCameraStream(camera.id).catch(() => {});
    }
  }, [camera.id, isRtsp]);

  const handleStart = useCallback(() => {
    setStopped(false);
    setError(null);
    // The connect useEffect re-runs when `stopped` flips to false.
  }, []);

  /* ----------------------------- render ------------------------------- */

  const mjpegSrc = useMemo(() => {
    if (!isMjpeg || stopped) return "";
    const proxied = buildCameraPreviewUrl(
      camera.id,
      "mjpeg",
      reconnectBust,
      0,
    );
    if (proxied) return proxied;
    if (!camera.url) return "";
    return mjpegUrlWithBust(camera.url, reconnectBust);
  }, [isMjpeg, camera.id, camera.url, stopped, reconnectBust]);

  const snapshotUrl = useMemo(() => {
    if (!isSnapshot || stopped) return "";
    const proxied = buildCameraPreviewUrl(
      camera.id,
      "snapshot",
      reconnectBust,
      snapshotTick,
    );
    if (proxied) return proxied;
    if (!camera.url) return "";
    return buildSnapshotUrl(camera.url, snapshotTick, reconnectBust);
  }, [isSnapshot, camera.id, camera.url, snapshotTick, stopped, reconnectBust]);

  return (
    <div
      className={cn(
        "group relative overflow-hidden bg-black",
        surveillance
          ? cn(
              "rounded-[4px] bg-[#0F1218] transition-transform duration-150 ease-out hover:scale-[1.01]",
              viewMode === "list" && "w-full max-w-[760px]",
              "border border-[rgba(255,255,255,0.08)] hover:border-2 hover:border-[#2979FF] hover:shadow-[0_0_0_1px_rgba(41,121,255,0.25)]",
            )
          : "rounded-2xl border border-slate-800/90 shadow-xl ring-1 ring-white/5",
      )}
    >
      {/* feed */}
      <div
        className={cn(
          "relative aspect-video w-full",
          surveillance && "bg-gradient-to-b from-[#1A1F28] to-[#0F1218]",
          surveillance && "cursor-pointer",
        )}
        onClick={surveillance ? () => onExpand(camera) : undefined}
      >
        {isWebcam || isRtsp ? (
          <video
            ref={videoRef}
            data-sms-face-attendance-capture={faceAttendanceCapture ? "1" : undefined}
            className={cn(
              "absolute inset-0 h-full w-full object-contain",
              surveillance && "pointer-events-none",
            )}
            muted
            playsInline
            autoPlay
          />
        ) : isMjpeg ? (
          // MJPEG stream — browser auto-decodes multipart/x-mixed-replace.
          // When stopped we render nothing so the browser drops the long-lived
          // multipart connection. `reconnectBust` + query params force a new TCP
          // connection when the phone app is restarted.
          stopped || !mjpegSrc ? null : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef}
              key={`mjpeg-${reconnectBust}`}
              src={mjpegSrc}
              alt={camera.name}
              data-sms-face-attendance-capture={faceAttendanceCapture ? "1" : undefined}
              decoding="async"
              fetchPriority="high"
              className={cn(
                "absolute inset-0 h-full w-full object-contain",
                surveillance && "pointer-events-none",
              )}
              onLoad={onIpFeedImageLoad}
              onError={onIpFeedImageError}
            />
          )
        ) : isSnapshot ? (
          // Snapshot — periodically re-fetched with a cache-buster
          // eslint-disable-next-line @next/next/no-img-element
          !snapshotUrl ? null : (
            <img
              ref={imgRef}
              key={`snap-${reconnectBust}`}
              src={snapshotUrl}
              alt={camera.name}
              data-sms-face-attendance-capture={faceAttendanceCapture ? "1" : undefined}
              decoding="async"
              fetchPriority="high"
              className={cn(
                "absolute inset-0 h-full w-full object-contain",
                surveillance && "pointer-events-none",
              )}
              onLoad={onIpFeedImageLoad}
              onError={onIpFeedImageError}
            />
          )
        ) : null}

        <canvas
          ref={overlayRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        />

        {surveillance ? (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-1 p-2">
              <div className="max-w-[70%] truncate rounded-[10px] bg-black/55 px-3 py-1.5 backdrop-blur-md ring-1 ring-white/10">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="min-w-0 truncate text-[13px] font-semibold tracking-tight text-white uppercase">
                    {camera.name}
                  </div>
                  {pinned ? (
                    <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[rgba(41,121,255,0.16)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#9CC3FF] ring-1 ring-[rgba(41,121,255,0.25)]">
                      <Pin className="h-3 w-3" />
                      Pin
                    </div>
                  ) : null}
                </div>
                {camera.location ? (
                  <div className="truncate text-[11px] text-white/60">
                    {camera.location}
                  </div>
                ) : null}
              </div>
              <div className="pointer-events-auto flex items-center gap-1">
                {status === "live" && !stopped && (
                  <div className="flex items-center gap-1 rounded-full bg-[rgba(0,0,0,0.7)] px-2 py-0.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#00E676]"
                      style={{
                        animation: "sv-live-dot-pulse 1.5s ease-in-out infinite",
                      }}
                    />
                    <span className="text-[9px] font-bold uppercase tracking-wide text-[#00E676]">
                      Live
                    </span>
                  </div>
                )}
                {status === "live" && !stopped && contactAlert ? (
                  <div
                    className="flex max-w-[min(200px,42vw)] items-center gap-1 rounded-full bg-[rgba(255,152,0,0.22)] px-2 py-0.5 ring-1 ring-[rgba(255,183,77,0.45)]"
                    title="Heavy overlap between two people for several frames — verify on video. This is not automatic fight detection."
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0 text-[#FFB74D]" />
                    <span className="truncate text-[9px] font-bold uppercase tracking-wide text-[#FFE0B2]">
                      Close contact
                    </span>
                  </div>
                ) : null}
                <button
                  type="button"
                  title={stopped ? "Start camera" : "Stop camera"}
                  onClick={(e) => {
                    e.stopPropagation();
                    stopped ? handleStart() : handleStop();
                  }}
                  className="grid h-6 w-6 place-items-center rounded-[2px] bg-black/55 text-white/80 ring-1 ring-white/10 backdrop-blur-sm hover:bg-black/70 hover:text-white"
                >
                  <Power className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title={detEnabled ? "Turn AI off" : "Turn AI on"}
                  disabled={stopped}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDetEnabled((d) => !d);
                  }}
                  className="grid h-6 w-6 place-items-center rounded-[2px] bg-black/55 text-white/80 ring-1 ring-white/10 backdrop-blur-sm hover:bg-black/70 hover:text-white disabled:opacity-30"
                >
                  {detEnabled ? <Zap className="h-3 w-3" /> : <ZapOff className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  title="Expand"
                  onClick={(e) => {
                    e.stopPropagation();
                    onExpand(camera);
                  }}
                  className="grid h-6 w-6 place-items-center rounded-[2px] bg-black/55 text-white/80 ring-1 ring-white/10 backdrop-blur-sm hover:bg-black/70 hover:text-white"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="Menu"
                  ref={(el) => {
                    menuBtnRef.current = el;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((o) => !o);
                  }}
                  className="grid h-6 w-6 place-items-center rounded-[2px] bg-black/55 text-white/80 ring-1 ring-white/10 backdrop-blur-sm hover:bg-black/70 hover:text-white"
                >
                  <MoreVertical className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-start bg-gradient-to-t from-black/65 to-transparent px-2 pb-1.5 pt-10">
              <span className="font-mono text-[11px] text-[rgba(255,255,255,0.5)]">
                {clockStr}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-1 bg-gradient-to-b from-black/70 to-transparent p-1.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-white">
                  <StatusDot status={status} analyzing={analyzing} stopped={stopped} />
                  <span className="truncate text-[11px] font-semibold uppercase tracking-wide">
                    {camera.name}
                  </span>
                  <SourceBadge type={camera.source_type} />
                  {contactAlert && status === "live" && !stopped ? (
                    <span
                      className="inline-flex items-center gap-0.5 rounded bg-amber-500/25 px-1 py-0.5 text-[8px] font-bold uppercase tracking-wide text-amber-100 ring-1 ring-amber-400/40"
                      title="Heavy overlap between two people for several frames — verify on video. Not automatic fight detection."
                    >
                      <AlertTriangle className="h-2.5 w-2.5" />
                      Contact
                    </span>
                  ) : null}
                </div>
                {camera.location && (
                  <div className="mt-0.5 hidden items-center gap-1 text-[10px] text-white/70 sm:flex">
                    <MapPin className="h-2.5 w-2.5" />
                    <span className="truncate">{camera.location}</span>
                  </div>
                )}
              </div>
              <div className="pointer-events-auto flex items-center gap-0.5">
                <IconBtn
                  title={stopped ? "Start camera" : "Stop camera"}
                  onClick={stopped ? handleStart : handleStop}
                  tone={stopped ? "ok" : "danger"}
                >
                  <Power className="h-3 w-3" />
                </IconBtn>
                <IconBtn
                  title={detEnabled ? "Turn AI off" : "Turn AI on"}
                  onClick={() => setDetEnabled((d) => !d)}
                  disabled={stopped}
                >
                  {detEnabled ? <Zap className="h-3 w-3" /> : <ZapOff className="h-3 w-3" />}
                </IconBtn>
                <IconBtn title="Expand" onClick={() => onExpand(camera)}>
                  <Maximize2 className="h-3 w-3" />
                </IconBtn>
                <IconBtn title="Menu" onClick={() => setMenuOpen((o) => !o)}>
                  <MoreVertical className="h-3 w-3" />
                </IconBtn>
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-end bg-gradient-to-t from-black/70 to-transparent p-1.5 text-white/85">
              <div className="flex items-center gap-2 font-mono text-[10px]">
                {(() => {
                  const ff = feedFps ?? null;
                  const df = detFps ?? null;
                  const ms = latency ?? null;
                  const fpsToShow = ff ?? df;
                  const laggy =
                    (ff !== null && ff < 8) ||
                    (df !== null && df < 6) ||
                    (ms !== null && ms > 700);
                  const ok =
                    (ff !== null && ff >= 12) &&
                    (df !== null ? df >= 8 : true) &&
                    (ms !== null ? ms <= 400 : true);
                  const tone = ok ? "bg-emerald-400/80" : laggy ? "bg-rose-400/80" : "bg-amber-300/80";
                  const label = ok ? "smooth" : laggy ? "lag" : "mid";
                  return (
                    <>
                      <span className={`h-2 w-2 rounded-full ${tone}`} title={label} />
                      {fpsToShow !== null && <span>{fpsToShow.toFixed(1)}fps</span>}
                    </>
                  );
                })()}
              </div>
            </div>
          </>
        )}

        {menuOpen && (
          <div
            ref={menuRef}
            className={cn(
              "absolute right-2 top-12 z-30 w-44 overflow-hidden text-sm text-white shadow-xl",
              surveillance
                ? "top-11 rounded-[4px] border border-[rgba(255,255,255,0.08)] bg-[#161B24]"
                : "rounded-lg border border-gray-800 bg-gray-900",
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={cn(
                "flex w-full items-center gap-2 px-3 py-2",
                surveillance ? "hover:bg-[rgba(255,255,255,0.06)]" : "hover:bg-gray-800",
              )}
              onClick={() => {
                setMenuOpen(false);
                if (isRtsp) {
                  void stopCameraStream(camera.id).then(() => connectHls());
                } else if (isWebcam) {
                  teardown();
                  void connectWebcam();
                } else if (isMjpeg || isSnapshot) {
                  hardReconnectFeed();
                } else {
                  setStatus("connecting");
                }
              }}
            >
              <RefreshCcw className="h-3.5 w-3.5" /> Reconnect
            </button>
            {onEdit && (
              <button
                type="button"
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2",
                  surveillance ? "hover:bg-[rgba(255,255,255,0.06)]" : "hover:bg-gray-800",
                )}
                onClick={() => {
                  setMenuOpen(false);
                  onEdit(camera);
                }}
              >
                <Pencil className="h-3.5 w-3.5" /> Edit camera
              </button>
            )}
            {onRemove ? (
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-rose-300 hover:bg-rose-900/40"
                onClick={() => {
                  setMenuOpen(false);
                  onRemove(camera);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove camera
              </button>
            ) : null}
          </div>
        )}

        {stopped ? (
          <Centered>
            <div className="grid h-12 w-12 place-items-center rounded-full bg-rose-600/20 text-rose-300">
              <Power className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-white/90">Camera stopped</p>
            <p className="mt-0.5 text-[11px] text-white/50">Feed and detection are off.</p>
            <button
              onClick={handleStart}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              <Power className="h-3.5 w-3.5" /> Start camera
            </button>
          </Centered>
        ) : status === "connecting" ? (
          <Centered>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-white/80" />
            <p className="mt-2 text-sm text-white/80">Connecting…</p>
          </Centered>
        ) : status === "error" ? (
          <Centered>
            <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
            <p className="mt-2 max-w-[85%] text-xs leading-relaxed text-rose-200">{error}</p>
            {(isMjpeg || isSnapshot) && camera.url && (
              <p className="mt-1 max-w-[85%] truncate font-mono text-[10px] text-white/40">
                {camera.url}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => {
                  if (isWebcam) {
                    setError(null);
                    void connectWebcam();
                    return;
                  }
                  if (isRtsp) {
                    setError(null);
                    void connectHls();
                    return;
                  }
                  if (isMjpeg || isSnapshot) {
                    hardReconnectFeed();
                    return;
                  }
                  setError(null);
                  setStatus("connecting");
                }}
                className="inline-flex items-center gap-1 rounded-md bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
              >
                <RefreshCcw className="h-3.5 w-3.5" /> Retry
              </button>
              {(isMjpeg || isSnapshot) && camera.url && (
                <a
                  href={camera.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 rounded-md bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
                >
                  Open URL
                </a>
              )}
              {onEdit && (
                <button
                  onClick={() => onEdit(camera)}
                  className="inline-flex items-center gap-1 rounded-md bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit URL
                </button>
              )}
            </div>
          </Centered>
        ) : status === "idle" ? (
          <Centered>
            <CameraIcon className="mx-auto h-8 w-8 text-white/60" />
            <p className="mt-2 text-xs text-white/60">Camera offline</p>
          </Centered>
        ) : null}
      </div>
    </div>
  );
}

/* ------------ small inline pieces ------------ */

function StatusDot({
  status,
  analyzing,
  stopped,
}: {
  status: LiveStatus;
  analyzing: boolean;
  stopped?: boolean;
}) {
  if (stopped)
    return <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />;
  if (status === "live")
    return (
      <span
        className={`inline-block h-2 w-2 rounded-full ${
          analyzing ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
        }`}
      />
    );
  if (status === "connecting")
    return <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400" />;
  if (status === "error")
    return <span className="inline-block h-2 w-2 rounded-full bg-rose-500" />;
  return <span className="inline-block h-2 w-2 rounded-full bg-gray-500" />;
}

function SourceBadge({ type }: { type: Camera["source_type"] }) {
  const map: Record<Camera["source_type"], { label: string; cls: string }> = {
    webcam: { label: "CAM", cls: "bg-sky-600/50" },
    mjpeg: { label: "MJPEG", cls: "bg-violet-600/50" },
    snapshot: { label: "SNAP", cls: "bg-teal-600/50" },
    rtsp: { label: "RTSP", cls: "bg-rose-600/50" },
  };
  const m = map[type];
  return (
    <span
      className={`hidden rounded ${m.cls} px-1 py-0.5 text-[8px] font-bold tracking-wider backdrop-blur sm:inline-block`}
    >
      {m.label}
    </span>
  );
}

function IconBtn({
  children,
  title,
  onClick,
  tone,
  disabled,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  tone?: "default" | "danger" | "ok";
  disabled?: boolean;
}) {
  const toneClass =
    tone === "danger"
      ? "bg-rose-500/30 text-rose-100 hover:bg-rose-500/50"
      : tone === "ok"
        ? "bg-emerald-500/30 text-emerald-100 hover:bg-emerald-500/50"
        : "bg-white/10 text-white hover:bg-white/25";
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`grid h-6 w-6 place-items-center rounded transition-opacity ${toneClass} ${
        disabled
          ? "cursor-not-allowed opacity-30"
          : "opacity-60 hover:opacity-100 group-hover:opacity-100"
      } ${tone ? "opacity-100" : ""}`}
    >
      {children}
    </button>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  // The wrapper is `pointer-events-none` so the dim background never blocks
  // the HUD action buttons (edit / stop / menu) sitting above it in the tile.
  // Interactive children inside re-enable pointer events via `pointer-events-auto`.
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-black/50 text-center">
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}

/**
 * Add cache-bust params so the browser opens a *new* HTTP connection to
 * the phone (required after IP Webcam is stopped and started again).
 */
function mjpegUrlWithBust(url: string, bust: number): string {
  try {
    const u = new URL(url);
    u.searchParams.set("_rt", String(bust));
    u.searchParams.set("_ts", String(Date.now()));
    return u.toString();
  } catch {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}_rt=${bust}&_ts=${Date.now()}`;
  }
}

function buildSnapshotUrl(url: string, tick: number, bust: number): string {
  try {
    const u = new URL(url);
    u.searchParams.set("_t", String(tick));
    u.searchParams.set("_r", String(bust));
    return u.toString();
  } catch {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}_t=${tick}&_r=${bust}`;
  }
}

/**
 * Build a context-aware hint when an <img> MJPEG load fails.
 * The browser doesn't tell us *why* it failed (CORS, refused, wrong content
 * type, mixed content, …) so we infer the most likely cause from the URL
 * itself and surface a one-line nudge.
 */
function buildMjpegErrorHint(rawUrl: string): string {
  const url = (rawUrl || "").trim();
  if (!url) return "No stream URL configured.";

  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    return `Invalid URL: "${url}".`;
  }

  const path = parsed.pathname.replace(/\/+$/, "");
  const host = parsed.hostname;

  if (typeof window !== "undefined" && window.location.protocol === "https:" && parsed.protocol === "http:") {
    return "Mixed content blocked: the page is HTTPS but the camera URL is HTTP. Open the app over http:// or use an https stream.";
  }

  // IP Webcam / DroidCam: the root path returns an HTML control page,
  // not an MJPEG stream. This is by far the most common mistake.
  if (path === "" || path === "/") {
    return `That URL points at the phone's control page, not a video stream. Try ending the URL with /video — e.g. http://${host}:${parsed.port || "8080"}/video`;
  }

  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) === false && /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return `Cannot reach ${host}. Make sure the phone and this computer are on the same Wi‑Fi.`;
  }

  return `Could not load MJPEG stream from ${parsed.host}${parsed.pathname}. Check that the phone's IP Webcam server is running and the URL is correct.`;
}

/**
 * Call video.play() and silently swallow the AbortError that React
 * Strict Mode (and rapid source switching) commonly trigger:
 * "The play() request was interrupted by a new load request."
 */
async function safePlay(video: HTMLVideoElement): Promise<void> {
  try {
    await video.play();
  } catch (err) {
    const name = (err as Error)?.name;
    if (name === "AbortError" || name === "NotAllowedError") return;
    throw err;
  }
}
