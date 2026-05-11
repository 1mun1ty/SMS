"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ScanLine, Loader2, CameraOff } from "lucide-react";
import { api, setTokens } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { User } from "@/lib/types";
import { SmsLogo } from "@/components/landing/SmsLogo";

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
      }>("/auth/face-login/", fd);

      setTokens(data.access, data.refresh);
      setUser(data.user);
      toast.success(
        `Welcome, ${data.user.first_name || data.user.email} (${(
          data.match_score * 100
        ).toFixed(1)}% match)`,
      );

      stop();
      router.push(data.user.role === "admin" ? "/admin" : "/portal");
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
    <main className="landing-page-bg flex min-h-screen flex-col items-center px-4 py-10 text-slate-100 sm:py-14">
      <div className="w-full max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Home
        </Link>

        <section className="mt-5 rounded-2xl border border-white/[0.1] bg-gradient-to-br from-nydrax-purple/95 via-[#522089]/95 to-nydrax-pink/95 p-5 shadow-xl">
          <div className="mb-5 flex justify-center [&_a]:ring-offset-transparent">
            <SmsLogo />
          </div>
          <h1 className="text-center text-lg font-semibold text-white">Face login</h1>
          <p className="mt-1 text-center text-xs text-white/65">
            Look at the camera — we match you automatically.
          </p>

          <div className="relative mt-4 aspect-video overflow-hidden rounded-xl border border-white/15 bg-black/40">
            <video
              ref={videoRef}
              className="absolute inset-0 h-full w-full object-cover"
              muted
              playsInline
            />
            <canvas ref={canvasRef} className="hidden" />

            {active && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`aspect-square h-[68%] w-[68%] rounded-full border-[3px] ${
                    status === "matching"
                      ? "animate-pulse border-cyan-300/85"
                      : "border-dashed border-white/60"
                  }`}
                />
              </div>
            )}

            {active && (
              <div className="absolute left-1/2 top-2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                {status === "matching" && (
                  <Loader2 className="h-3 w-3 animate-spin text-cyan-300" aria-hidden />
                )}
                {status === "matching" ? "Matching…" : `Attempt ${attempts}`}
              </div>
            )}

            {!active && (
              <div className="absolute inset-0 grid place-items-center bg-black/45 text-white/70">
                <div className="text-center">
                  <CameraOff className="mx-auto h-8 w-8 opacity-75" aria-hidden />
                  <p className="mt-2 text-xs">Camera off</p>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-center">
            {!active ? (
              <button
                type="button"
                onClick={start}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white px-4 py-2 text-xs font-semibold text-nydrax-ink shadow-sm transition-colors hover:bg-white/95"
              >
                <ScanLine className="h-3.5 w-3.5 text-cyan-500" aria-hidden />
                Start
              </button>
            ) : (
              <button
                type="button"
                onClick={stop}
                className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/15"
              >
                Stop
              </button>
            )}
          </div>

          {active && lastError && attempts > 0 && (
            <p className="mt-3 text-center text-xs text-rose-200/95">{lastError}</p>
          )}

          <p className="mt-5 border-t border-white/10 pt-4 text-center text-[11px] text-white/50">
            <Link
              href="/portal-login"
              className="font-medium text-cyan-200/95 hover:underline"
            >
              Portal sign in
            </Link>
            <span className="mx-2 text-white/25">·</span>
            <Link href="/register-face" className="font-medium text-white/80 hover:underline">
              Register face
            </Link>
            <span className="mx-2 text-white/25">·</span>
            <Link href="/admin-login" className="font-medium text-white/80 hover:underline">
              Admin sign in
            </Link>
          </p>
          <p className="mt-2 text-center text-[10px] text-white/40">
            Password login works after you add a password inside the portal (students
            &amp; teachers).
          </p>
        </section>
      </div>
    </main>
  );
}
