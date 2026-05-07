"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { AxiosError } from "axios";
import { Upload, X } from "lucide-react";
import { analyzeLandingPreviewFrame } from "@/lib/cameras";
import type { BoundingBox } from "@/lib/types";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function mapBackendFacesToPercent(
  intrinsicW: number,
  intrinsicH: number,
  containerW: number,
  containerH: number,
  faces: readonly BoundingBox[],
): Array<{ left: number; top: number; width: number; height: number }> {
  if (!intrinsicW || !intrinsicH || !containerW || !containerH) return [];

  const scale = Math.min(containerW / intrinsicW, containerH / intrinsicH);
  const rw = intrinsicW * scale;
  const rh = intrinsicH * scale;
  const ox = (containerW - rw) / 2;
  const oy = (containerH - rh) / 2;

  return faces.map((f) => {
    const bw = f.x2 - f.x1;
    const bh = f.y2 - f.y1;
    return {
      left: ((ox + f.x1 * scale) / containerW) * 100,
      top: ((oy + f.y1 * scale) / containerH) * 100,
      width: ((bw * scale) / containerW) * 100,
      height: ((bh * scale) / containerH) * 100,
    };
  });
}

function previewErrorMessage(err: unknown): string {
  if (err instanceof AxiosError) {
    const raw = err.response?.data as { detail?: unknown } | undefined;
    const detail = raw?.detail;
    if (typeof detail === "string") return detail;
    if (detail !== undefined && typeof detail !== "string") {
      try {
        return JSON.stringify(detail);
      } catch {
        return "Validation error from detection API.";
      }
    }
    const st = err.response?.status;
    if (st === 429) {
      return "Too many preview requests — wait a moment.";
    }
    if (st && st >= 400) {
      return (
        err.response?.statusText?.trim() ||
        `Detection API returned HTTP ${st}.`
      );
    }
    if (!err.response) {
      const code = err.code;
      const msg = err.message ?? "";
      if (
        code === "ECONNABORTED" ||
        code === AxiosError.ETIMEDOUT ||
        /timeout/i.test(msg)
      ) {
        return "Request timed out — the first preview can take 1–3 minutes while models load on CPU. Keep Django running and upload again.";
      }
      if (code === "ECONNREFUSED" || code === "ENOTFOUND") {
        return "Cannot connect to the API. Start Django and ensure Next.js rewrites match your backend URL (NEXT_PUBLIC_API_URL when starting npm run dev).";
      }
      return "Cannot reach the detection API. Start the backend and check NEXT_PUBLIC_API_URL or the dev proxy.";
    }
  }
  return "Preview detection failed.";
}

export function HeroLivePreview() {
  const imgRef = useRef<HTMLImageElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadFileRef = useRef<File | null>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fileHint, setFileHint] = useState<string | null>(null);
  const [faceBoxes, setFaceBoxes] = useState<
    Array<{ left: number; top: number; width: number; height: number }>
  >([]);
  const [faceCount, setFaceCount] = useState(0);
  const [serverFaces, setServerFaces] = useState<BoundingBox[]>([]);
  const [previewOk, setPreviewOk] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const revokeUrl = useCallback((url: string | null) => {
    if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    return () => revokeUrl(imageUrl);
  }, [imageUrl, revokeUrl]);

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    setFileHint(null);
    setPreviewError(null);
    setPreviewOk(false);
    setServerFaces([]);
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setFileHint("Please choose an image (JPEG, PNG, WebP, …).");
      uploadFileRef.current = null;
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFileHint("Use a smaller image (about 8 MB max).");
      uploadFileRef.current = null;
      return;
    }

    revokeUrl(imageUrl);
    uploadFileRef.current = file;
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setFaceBoxes([]);
    setFaceCount(0);
  };

  const clearImage = () => {
    revokeUrl(imageUrl);
    uploadFileRef.current = null;
    setImageUrl(null);
    setFaceBoxes([]);
    setFaceCount(0);
    setFileHint(null);
    setServerFaces([]);
    setPreviewOk(false);
    setPreviewError(null);
  };

  /** One inference per upload — same pixels do not need repeated ML runs. */
  useEffect(() => {
    const file = uploadFileRef.current;
    if (!imageUrl || !file) return;

    let cancelled = false;

    (async () => {
      const activeFile = uploadFileRef.current;
      if (!activeFile) return;
      try {
        const data = await analyzeLandingPreviewFrame(activeFile);
        if (cancelled || uploadFileRef.current !== activeFile) return;
        setPreviewOk(true);
        setPreviewError(null);
        setServerFaces(Array.isArray(data.faces) ? data.faces : []);
      } catch (err) {
        if (cancelled || uploadFileRef.current !== activeFile) return;
        setPreviewOk(false);
        setPreviewError(previewErrorMessage(err));
        setServerFaces([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  useEffect(() => {
    const img = imgRef.current;
    const container = feedRef.current;
    if (!img || !container) return;

    const applyLayout = () => {
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (!iw || !ih || !cw || !ch) {
        setFaceBoxes([]);
        setFaceCount(0);
        return;
      }
      const boxes = mapBackendFacesToPercent(iw, ih, cw, ch, serverFaces);
      setFaceBoxes(boxes);
      setFaceCount(serverFaces.length);
    };

    applyLayout();
    const ro = new ResizeObserver(() => applyLayout());
    ro.observe(container);
    img.addEventListener("load", applyLayout);
    return () => {
      ro.disconnect();
      img.removeEventListener("load", applyLayout);
    };
  }, [serverFaces, imageUrl]);

  const showDemoDecor = !imageUrl;
  const liveStats = Boolean(imageUrl && previewOk);

  /**
   * Demo tile only: treat “alert” as empty frame. Real incident cues for crowded
   * scenes need live worker logic (see contact_alert on camera tiles), not geometry on a photo.
   */
  const alertsCountLive = faceCount === 0 ? 1 : 0;

  const detectedDisplay = liveStats
    ? String(faceCount)
    : !imageUrl
      ? "12"
      : "—";

  const presentDisplay = liveStats
    ? String(faceCount)
    : !imageUrl
      ? "34"
      : "—";

  /** Local preview: empty-frame hint only (honest vs. fake “fight” from one photo). */
  const alertsDisplay = liveStats
    ? String(alertsCountLive)
    : !imageUrl
      ? "2"
      : "—";

  const previewSubtitle: string | null = !imageUrl
    ? "Decorative demo · upload a photo for real face outlines only"
    : previewOk
      ? null
      : previewError
        ? "Preview detection did not run."
        : "Contacting the detection server…";

  const feedChipHint =
    !imageUrl || previewOk
      ? undefined
      : previewError
        ? previewError
        : "Sending your photo to the backend preview endpoint.";

  return (
    <div className="relative">
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.10] bg-white/[0.05] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-md sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-white/90">
              Session preview
            </p>
            {previewSubtitle ? (
              <p className="mt-0.5 text-[10px] leading-snug text-white/45">
                {previewSubtitle}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="Upload a photo for preview"
              onChange={onFileChange}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.09] px-2.5 py-1.5 text-[10px] font-semibold text-white/90 ring-1 ring-white/[0.12] transition-colors hover:bg-white/[0.14]"
            >
              <Upload className="h-3.5 w-3.5 opacity-90" aria-hidden />
              Upload photo
            </button>
            {imageUrl ? (
              <button
                type="button"
                onClick={clearImage}
                className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2 py-1.5 text-[10px] font-semibold text-white/75 ring-1 ring-white/10 hover:bg-white/10"
                aria-label="Remove uploaded photo"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
                Clear
              </button>
            ) : null}
            <span className="hero-live-badge inline-flex items-center gap-1.5 rounded-full bg-emerald-500/[0.12] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-100 ring-1 ring-emerald-400/35">
              <span className="hero-live-dot h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]" />
              Live
            </span>
          </div>
        </div>

        {fileHint ? (
          <p className="mt-2 text-[10px] text-amber-200/90" role="status">
            {fileHint}
          </p>
        ) : null}
        {previewError && imageUrl ? (
          <p className="mt-2 text-[10px] text-amber-200/90" role="status">
            {previewError}
          </p>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_104px]">
          <div
            ref={feedRef}
            className="hero-live-feed relative aspect-[5/4] min-h-[156px] overflow-hidden rounded-xl bg-black ring-1 ring-white/[0.08] sm:min-h-[172px]"
          >
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={imageUrl}
                alt=""
                className="absolute inset-0 z-0 h-full w-full object-contain"
              />
            ) : (
              <div className="absolute inset-0 z-0 bg-gradient-to-br from-slate-950/95 via-slate-900/55 to-nydrax-purple/30" />
            )}

            {showDemoDecor ? (
              <>
                <div
                  className="pointer-events-none absolute inset-0 z-[1] opacity-[0.06]"
                  style={{
                    backgroundImage: `
                  linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px),
                  linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)
                `,
                    backgroundSize: "20px 20px",
                  }}
                  aria-hidden
                />
                <div
                  className="hero-live-shimmer pointer-events-none absolute inset-0 z-[1]"
                  aria-hidden
                />
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-full overflow-hidden"
                  aria-hidden
                >
                  <div className="hero-live-scan-bar absolute inset-y-[-12%] w-[42%] bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-[0.45]" />
                </div>
              </>
            ) : null}

            {faceBoxes.map((b, i) => (
              <div
                key={`face-${i}`}
                className="pointer-events-none absolute z-[3] rounded-md border-2 border-emerald-400/95 shadow-[0_0_14px_rgba(52,211,153,0.45)]"
                style={{
                  left: `${b.left}%`,
                  top: `${b.top}%`,
                  width: `${b.width}%`,
                  height: `${b.height}%`,
                }}
                aria-hidden
              />
            ))}

            {showDemoDecor ? (
              <div className="pointer-events-none absolute inset-0 z-[2]" aria-hidden>
                <div className="hero-live-detect hero-live-detect--a absolute rounded-md border border-emerald-400/[0.55]" />
                <div className="hero-live-detect hero-live-detect--b absolute rounded-md border border-violet-400/[0.5]" />
                <div className="hero-live-detect hero-live-detect--c absolute rounded-md border border-sky-400/[0.45]" />
              </div>
            ) : null}

            <div className="absolute bottom-2.5 left-2.5 z-[4] flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-2">
              <span
                className="rounded-md bg-black/45 px-2 py-1 text-[9px] font-medium text-white/90 ring-1 ring-white/10 backdrop-blur-sm"
                title={feedChipHint}
              >
                {!imageUrl ? (
                  <>
                    <span className="hero-live-micro-dot mr-1 inline-block h-1 w-1 rounded-full bg-white align-middle" />
                    Demo motion
                  </>
                ) : previewOk ? (
                  <>
                    <span className="hero-live-micro-dot mr-1 inline-block h-1 w-1 rounded-full bg-emerald-400 align-middle" />
                    Live detection
                  </>
                ) : previewError ? (
                  <>
                    <span className="hero-live-micro-dot mr-1 inline-block h-1 w-1 rounded-full bg-amber-400 align-middle" />
                    Server preview offline
                  </>
                ) : (
                  <>
                    <span className="hero-live-micro-dot mr-1 inline-block h-1 w-1 rounded-full bg-white/60 align-middle" />
                    Connecting…
                  </>
                )}
              </span>
            </div>

            <div className="absolute right-2 top-2 z-[4] rounded-md bg-black/40 px-2 py-1 font-mono text-[10px] tabular-nums text-emerald-200/95 ring-1 ring-white/10 backdrop-blur-sm">
              {!imageUrl ? (
                <>
                  <span className="hero-live-fps-label">24</span>{" "}
                  <span className="text-white/50">FPS</span>
                </>
              ) : liveStats ? (
                <>
                  <span className="hero-live-fps-label">{faceCount}</span>{" "}
                  <span className="text-white/50">face{faceCount === 1 ? "" : "s"}</span>
                </>
              ) : (
                <span className="text-white/45">—</span>
              )}
            </div>
          </div>

          <div
            className="flex flex-col gap-2 sm:gap-2.5"
            aria-live="polite"
            aria-label={
              liveStats
                ? `Live preview counts: ${faceCount} detected, ${faceCount} present, ${alertsCountLive} alerts`
                : undefined
            }
          >
            <HeroStat
              label="Detected"
              value={detectedDisplay}
              live={liveStats}
              accent="from-emerald-400/90 to-cyan-400/70"
              delay={0}
            />
            <HeroStat
              label="Alerts"
              value={alertsDisplay}
              live={liveStats}
              accent="from-rose-400/90 to-fuchsia-500/70"
              delay={0.15}
            />
            <HeroStat
              label="Present"
              value={presentDisplay}
              live={liveStats}
              accent="from-indigo-400/85 to-violet-500/75"
              delay={0.3}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3 sm:flex-nowrap">
          {["Attendance", "Incidents", "Exports"].map((label) => (
            <span
              key={label}
              className="hero-live-chip flex-1 rounded-lg bg-white/[0.06] px-3 py-2 text-center text-[10px] font-semibold text-white/[0.82] ring-1 ring-white/[0.08] sm:flex-none sm:min-w-[5.5rem]"
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function HeroStat({
  label,
  value,
  accent,
  delay,
  live,
}: {
  label: string;
  value: string;
  accent: string;
  delay: number;
  live?: boolean;
}) {
  return (
    <div
      className={`hero-live-stat flex items-center justify-between gap-2 rounded-xl bg-white/[0.07] px-3 py-2 ring-1 ring-white/[0.08] transition-colors duration-200 ${live ? "ring-emerald-400/15" : ""}`}
      style={{ animationDelay: `${delay}s` }}
    >
      <div>
        <div className="text-[9px] font-semibold uppercase tracking-wide text-white/45">
          {label}
        </div>
        <div className="mt-0.5 text-base font-bold tabular-nums text-white">
          {value}
        </div>
      </div>
      <div
        className={`h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br ${accent} opacity-95 shadow-lg shadow-black/25`}
      />
    </div>
  );
}
