"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, RefreshCcw, X } from "lucide-react";
import { toast } from "sonner";

type Mode = "single" | "multi";

interface Props {
  mode?: Mode;
  targetCount?: number;
  autoStart?: boolean;
  onCapture?: (blob: Blob) => void;
  onCaptureAll?: (blobs: Blob[]) => void;
  overlayText?: string;
}

export function WebcamCapture({
  mode = "single",
  targetCount = 5,
  autoStart = false,
  onCapture,
  onCaptureAll,
  overlayText,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [active, setActive] = useState(false);
  const [shots, setShots] = useState<Blob[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setActive(true);
    } catch {
      toast.error("Unable to access camera. Please allow permissions.");
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  }, []);

  useEffect(() => {
    if (autoStart) startCamera();
    return () => stopCamera();
  }, [autoStart, startCamera, stopCamera]);

  const grabBlob = useCallback(async (): Promise<Blob | null> => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return null;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob | null>((res) =>
      canvas.toBlob((b) => res(b), "image/jpeg", 0.9),
    );
  }, []);

  async function snap() {
    const blob = await grabBlob();
    if (!blob) return;
    if (mode === "single") {
      onCapture?.(blob);
      return;
    }
    const preview = URL.createObjectURL(blob);
    const nextShots = [...shots, blob];
    setShots(nextShots);
    setPreviews((prev) => [...prev, preview]);
    if (nextShots.length >= targetCount) {
      // Defer to next tick so React can flush its own state updates before
      // the parent calls setState (prevents "setState during render" warning).
      setTimeout(() => onCaptureAll?.(nextShots), 0);
    }
  }

  function removeShot(index: number) {
    setShots((prev) => prev.filter((_, i) => i !== index));
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[index]);
      return prev.filter((_, i) => i !== index);
    });
  }

  function reset() {
    previews.forEach(URL.revokeObjectURL);
    setShots([]);
    setPreviews([]);
  }

  return (
    <div className="w-full">
      <div className="relative overflow-hidden rounded-xl bg-black aspect-video">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          muted
          playsInline
        />
        <canvas ref={canvasRef} className="hidden" />

        {active && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="h-[70%] w-[70%] aspect-square rounded-full border-4 border-white/60 border-dashed" />
          </div>
        )}

        {overlayText && active && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-xs font-medium text-white backdrop-blur">
            {overlayText}
          </div>
        )}

        {!active && (
          <div className="absolute inset-0 grid place-items-center text-white/70">
            <div className="text-center">
              <CameraOff className="mx-auto h-12 w-12" />
              <p className="mt-2 text-sm">Camera is off</p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {!active ? (
          <button onClick={startCamera} className="btn-primary">
            <Camera className="h-4 w-4" /> Start camera
          </button>
        ) : (
          <>
            <button onClick={snap} className="btn-primary">
              <Camera className="h-4 w-4" />
              {mode === "single" ? "Capture" : `Capture (${shots.length}/${targetCount})`}
            </button>
            <button onClick={stopCamera} className="btn-secondary">
              <CameraOff className="h-4 w-4" /> Stop
            </button>
            {mode === "multi" && shots.length > 0 && (
              <button onClick={reset} className="btn-ghost">
                <RefreshCcw className="h-4 w-4" /> Reset
              </button>
            )}
          </>
        )}
      </div>

      {mode === "multi" && previews.length > 0 && (
        <div className="mt-4 grid grid-cols-5 gap-2">
          {previews.map((src, i) => (
            <div
              key={src}
              className="relative aspect-square overflow-hidden rounded-lg border"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`shot ${i + 1}`} className="h-full w-full object-cover" />
              <button
                onClick={() => removeShot(i)}
                className="absolute top-1 right-1 rounded-full bg-red-600 p-1 text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
