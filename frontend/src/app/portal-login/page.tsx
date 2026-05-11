"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Loader2, LogIn } from "lucide-react";
import { api, clearTokens, setTokens } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { User } from "@/lib/types";
import { SmsLogo } from "@/components/landing/SmsLogo";

const fieldClass =
  "w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-cyan-400/55 focus:ring-2 focus:ring-cyan-400/25";

const labelClass =
  "mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-white/45";

/**
 * Username/email + password for students and teachers who completed Face login
 * and added a portal password. Admins should use /admin-login.
 */
export default function PortalLoginPage() {
  const router = useRouter();
  const setUser = useAuthStore((s) => s.setUser);
  const clearAuth = useAuthStore((s) => s.clear);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ identifier: "", password: "" });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const id = form.identifier
        .trim()
        .replace(/[\u200b-\u200d\uFEFF]/g, "");
      const body =
        id.includes("@")
          ? { email: id, password: form.password }
          : { username: id, password: form.password };
      const { data } = await api.post<{
        access: string;
        refresh: string;
        user: User;
      }>("/auth/login/", body);
      setTokens(data.access, data.refresh);
      setUser(data.user);
      if (data.user.role === "admin") {
        clearTokens();
        clearAuth();
        toast.error(
          "Administrators sign in on the admin page. Opening admin sign-in…",
        );
        router.replace("/admin-login");
        return;
      }
      if (data.user.role !== "student" && data.user.role !== "teacher") {
        clearTokens();
        clearAuth();
        toast.error("This account cannot use the student and teacher portal.");
        return;
      }
      toast.success(
        `Welcome back, ${data.user.first_name || data.user.username || data.user.email}`,
      );
      router.push("/portal");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { detail?: string } } }).response?.data
          ?.detail ?? "Invalid email, username, or password.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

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
          <h1 className="text-center text-lg font-semibold text-white">
            Portal sign in
          </h1>
          <p className="mt-1 text-center text-xs text-white/65">
            Use your <strong className="font-semibold text-white/85">email</strong>{" "}
            or <strong className="font-semibold text-white/85">username</strong>{" "}
            and the password you added after Face login. New users: register your
            face, sign in with Face once, then set your password in the portal.
          </p>

          <form onSubmit={onSubmit} className="mt-4 space-y-3">
            <div>
              <label className={labelClass} htmlFor="portal-identifier">
                Email or username
              </label>
              <input
                id="portal-identifier"
                type="text"
                required
                autoComplete="username"
                className={fieldClass}
                placeholder="you@sms.local or roll number"
                value={form.identifier}
                onChange={(e) =>
                  setForm({ ...form, identifier: e.target.value })
                }
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="portal-password">
                Password
              </label>
              <input
                id="portal-password"
                type="password"
                required
                autoComplete="current-password"
                className={fieldClass}
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white px-4 py-3 text-sm font-semibold text-nydrax-ink shadow-md transition-colors hover:bg-white/95 disabled:opacity-60"
            >
              {loading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              )}
              {!loading && (
                <LogIn className="h-4 w-4 text-cyan-600" aria-hidden />
              )}
              Sign in
            </button>
          </form>

          <p className="mt-5 border-t border-white/10 pt-4 text-center text-[11px] text-white/50">
            <Link
              href="/face-login"
              className="font-medium text-white/80 hover:underline"
            >
              Face login
            </Link>
            <span className="mx-2 text-white/25">·</span>
            <Link
              href="/register-face"
              className="font-medium text-white/80 hover:underline"
            >
              Register face
            </Link>
            <span className="mx-2 text-white/25">·</span>
            <Link
              href="/admin-login"
              className="font-medium text-white/80 hover:underline"
            >
              Admin sign in
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
