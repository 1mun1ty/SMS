"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ScanFace, Loader2, CameraOff } from "lucide-react";
import { api, setTokens } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { User } from "@/lib/types";

export default function FaceLoginPage() {
  const router = useRouter();
  const setUser = useAuthStore((s) => s.setUser);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const busyRef = useRef(false);

  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<"idle" | "scanning" | "matching">("idle");
  const [attempts, setAttempts] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);

  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
    setStatus("idle");
  }, []);

  const grabFrame = useCallback(async (): Promise<Blob | null> => {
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

  const attempt = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setStatus("matching");
    try {
      const blob = await grabFrame();
      if (!blob) return;
      const fd = new FormData();
      fd.append("image", blob, "frame.jpg");

      const { data } = await api.post<{
        access: string;
        refresh: string;
        user: User;
        match_score: number;
      }>("/auth/face-login/", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setTokens(data.access, data.refresh);
      setUser(data.user);
      toast.success(
        `Welcome, ${data.user.first_name || data.user.email} (${(
          data.match_score * 100
        ).toFixed(1)}% match)`,
      );

      stop();
      const route = data.user.role === "admin" ? "/dashboard" : "/portal";
      router.push(route);
    } catch (err) {
      const res = (err as { response?: { status?: number; data?: { detail?: string } } })
        .response;
      const detail = res?.data?.detail ?? "Scanning…";
      setLastError(detail);
      setAttempts((a) => a + 1);
      setStatus("scanning");
    } finally {
      busyRef.current = false;
    }
  }, [grabFrame, router, setUser, stop]);

  async function start() {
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
      setStatus("scanning");
      setAttempts(0);
      setLastError(null);

      intervalRef.current = setInterval(attempt, 2500);
    } catch {
      toast.error("Unable to access camera.");
    }
  }

  useEffect(() => {
    return () => stop();
  }, [stop]);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to home
      </Link>

      <div className="mt-8 text-center">
        <ScanFace className="mx-auto h-12 w-12 text-brand-600" />
        <h1 className="mt-4 text-3xl font-bold">Sign in with your face</h1>
        <p className="mt-2 text-gray-600 dark:text-gray-400">
          Look directly at the camera. The system will match you automatically.
        </p>
      </div>

      <div className="mt-10 card">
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
              <div
                className={`h-[70%] w-[70%] aspect-square rounded-full border-4 ${
                  status === "matching"
                    ? "border-amber-400 animate-pulse"
                    : "border-white/70 border-dashed"
                }`}
              />
            </div>
          )}

          {active && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-black/60 px-4 py-1.5 text-xs font-medium text-white backdrop-blur">
              {status === "matching" && (
                <Loader2 className="h-3 w-3 animate-spin" />
              )}
              {status === "matching"
                ? "Matching…"
                : `Scanning (attempt ${attempts})`}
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

        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {!active ? (
            <button onClick={start} className="btn-primary">
              <ScanFace className="h-4 w-4" /> Start face login
            </button>
          ) : (
            <button onClick={stop} className="btn-secondary">
              Stop
            </button>
          )}
        </div>

        {active && lastError && attempts > 0 && (
          <p className="mt-4 text-center text-sm text-gray-500">
            {lastError}
          </p>
        )}

        <div className="mt-8 border-t pt-6 text-center text-sm text-gray-500">
          Haven&apos;t registered your face yet?{" "}
          <Link href="/register-face" className="font-medium text-brand-600 hover:underline">
            Register face
          </Link>
          {" • "}
          <Link href="/login" className="font-medium text-brand-600 hover:underline">
            Admin sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
