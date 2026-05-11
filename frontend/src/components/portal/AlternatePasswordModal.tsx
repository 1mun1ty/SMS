"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { KeyRound, Loader2, X, Copy, CheckCircle2, ScanLine } from "lucide-react";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { User } from "@/lib/types";
import {
  OPEN_BACKUP_PASSWORD_EVENT,
  openBackupPasswordModal,
} from "@/components/portal/openBackupPasswordModal";

const LATER_KEY = "sms_portal_pw_modal_later";

/** Matches landing hero inputs on gradient panels */
function ModalInput({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={
        "w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-cyan-400/55 focus:ring-2 focus:ring-cyan-400/25 " +
        (className ?? "")
      }
    />
  );
}

export function AlternatePasswordModal() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const [newPass, setNewPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [currentPass, setCurrentPass] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<"form" | "success">("form");

  const [laterDismissed, setLaterDismissed] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(LATER_KEY)) {
        setLaterDismissed(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    function onOpen() {
      setManualOpen(true);
      setStep("form");
      setNewPass("");
      setConfirm("");
      setCurrentPass("");
    }
    window.addEventListener(OPEN_BACKUP_PASSWORD_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_BACKUP_PASSWORD_EVENT, onOpen);
  }, []);

  if (!user || (user.role !== "student" && user.role !== "teacher")) {
    return null;
  }

  const configured = user.portal_password_configured === true;
  const needsSetup = !configured;

  const showModal =
    step === "success" ||
    (configured && manualOpen) ||
    (needsSetup && (!laterDismissed || manualOpen));

  const showFab =
    needsSetup && laterDismissed && !manualOpen && step === "form";

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy — select and copy manually.");
    }
  }

  function resetForm() {
    setNewPass("");
    setConfirm("");
    setCurrentPass("");
    setStep("form");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const body: Record<string, string> = {
        new_password: newPass,
        new_password_confirm: confirm,
      };
      if (configured) {
        body.current_password = currentPass;
      }
      const { data } = await api.post<{ user: User }>("/auth/me/password/", body);
      setUser(data.user);
      setStep("success");
      try {
        sessionStorage.removeItem(LATER_KEY);
      } catch {
        /* ignore */
      }
      setLaterDismissed(false);
      toast.success(configured ? "Password updated." : "Password added.");
    } catch (err: unknown) {
      const ax = err as {
        response?: { data?: Record<string, string[] | string | undefined> };
      };
      const raw = ax.response?.data;
      const detail =
        typeof raw?.detail === "string"
          ? raw.detail
          : typeof raw === "object" && raw
            ? Object.entries(raw)
                .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
                .join(" ")
            : "Could not save password.";
      toast.error(detail);
    } finally {
      setLoading(false);
    }
  }

  function closeHeaderAction() {
    if (step === "success") {
      setManualOpen(false);
      resetForm();
      return;
    }
    if (configured) {
      setManualOpen(false);
      resetForm();
      return;
    }
    remindLater();
  }

  function remindLater() {
    try {
      sessionStorage.setItem(LATER_KEY, "1");
    } catch {
      /* ignore */
    }
    setLaterDismissed(true);
    setManualOpen(false);
    resetForm();
  }

  function onGotIt() {
    setManualOpen(false);
    resetForm();
  }

  return (
    <>
      {showFab && (
        <button
          type="button"
          onClick={() => openBackupPasswordModal()}
          className="sms-fab-idle group fixed bottom-6 right-6 z-[90] flex items-center gap-3 rounded-full border border-white/20 bg-gradient-to-r from-nydrax-purple via-[#6b21a8] to-nydrax-pink px-4 py-3 pr-5 text-sm font-semibold text-white shadow-[0_12px_44px_rgba(74,20,140,0.42),0_4px_14px_rgba(216,27,96,0.28)] ring-2 ring-white/10 transition-[transform,box-shadow] hover:scale-[1.03] hover:shadow-[0_16px_52px_rgba(74,20,140,0.52),0_6px_20px_rgba(216,27,96,0.35)] active:scale-[0.98] sm:bottom-8 sm:right-8"
        >
          <span
            className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15 shadow-inner ring-1 ring-white/25 transition-colors group-hover:bg-white/25"
            aria-hidden
          >
            <ScanLine className="h-[18px] w-[18px] text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.45)]" />
            <span className="absolute inset-0 rounded-full bg-gradient-to-t from-transparent via-white/5 to-white/15 opacity-60" />
          </span>
          <span className="pr-0.5 text-left leading-tight drop-shadow-sm">
            <span className="block text-[11px] font-medium uppercase tracking-[0.14em] text-white/55">
              Quick setup
            </span>
            <span className="block text-[15px] font-semibold tracking-tight">Add password</span>
          </span>
        </button>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#06060a]/80 p-4 backdrop-blur-md"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 90% 60% at 50% -10%, rgba(74, 20, 140, 0.35), transparent 55%), radial-gradient(ellipse 55% 45% at 100% 80%, rgba(216, 27, 96, 0.14), transparent 45%)",
          }}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && step === "success") {
              onGotIt();
            }
          }}
        >
          <div
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-nydrax-purple via-[#522089] to-nydrax-pink text-white shadow-[0_28px_90px_rgba(0,0,0,0.55)] max-h-[90vh] overflow-y-auto sm:max-h-none sm:overflow-y-visible"
            role="dialog"
            aria-modal="true"
            aria-labelledby="backup-pw-title"
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.12]"
              style={{
                backgroundImage:
                  "linear-gradient(125deg, transparent 40%, rgba(255,255,255,0.5) 50%, transparent 60%)",
                backgroundSize: "200% 100%",
              }}
              aria-hidden
            />

            <button
              type="button"
              onClick={closeHeaderAction}
              className="absolute right-3 top-3 z-10 rounded-xl border border-white/10 bg-black/20 p-2 text-white/75 backdrop-blur-sm transition-colors hover:bg-black/35 hover:text-white"
              aria-label={
                step === "success"
                  ? "Close"
                  : configured
                    ? "Close"
                    : "Remind me later"
              }
            >
              <X className="h-5 w-5" />
            </button>

            <div className="relative p-3.5 pt-8 sm:p-4 sm:pt-9">
              <div className="mb-4 flex justify-center">
                <div className="grid h-11 w-11 place-items-center rounded-2xl border border-white/20 bg-black/25 shadow-lg backdrop-blur-sm">
                  <KeyRound className="h-5.5 w-5.5 text-cyan-300 drop-shadow-[0_0_12px_rgba(34,211,238,0.35)]" aria-hidden />
                </div>
              </div>

              {step === "form" && (
                <>
                  <p className="text-center text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                    {configured ? "Security" : "Alternate sign-in"}
                  </p>
                  <h2
                    id="backup-pw-title"
                    className="mt-2 text-center text-lg font-semibold leading-tight tracking-tight text-white"
                  >
                    {configured ? "Change password" : "Add your password"}
                  </h2>
                  <p className="mt-2 text-center text-[13px] leading-relaxed text-white/70">
                    {configured
                      ? "Enter your current password, then choose a new one."
                      : "Choose a password to sign in with your email or username on the Portal sign-in page — or keep using Face login anytime."}
                  </p>

                  <div className="mt-4 grid gap-2 rounded-2xl border border-white/12 bg-black/25 p-2.5 backdrop-blur-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
                          Email
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[12.5px] text-white" title={user.email}>
                          {user.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText("Email", user.email)}
                        className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/18"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
                          Username
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[12.5px] text-white" title={user.username}>
                          {user.username}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText("Username", user.username)}
                        className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/18"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>

                  <form onSubmit={submit} className="mt-4 space-y-3">
                    {configured && (
                      <div>
                        <label
                          className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-white/45"
                          htmlFor="modal-current"
                        >
                          Current password
                        </label>
                        <ModalInput
                          id="modal-current"
                          type="password"
                          autoComplete="current-password"
                          required
                          value={currentPass}
                          onChange={(e) => setCurrentPass(e.target.value)}
                        />
                      </div>
                    )}
                    <div>
                      <label
                        className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-white/45"
                        htmlFor="modal-new"
                      >
                        New password
                      </label>
                      <ModalInput
                        id="modal-new"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        placeholder="At least 8 characters"
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                      />
                    </div>
                    <div>
                      <label
                        className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-white/45"
                        htmlFor="modal-confirm"
                      >
                        Confirm password
                      </label>
                      <ModalInput
                        id="modal-confirm"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white px-4 py-3 text-sm font-semibold text-nydrax-ink shadow-md transition-colors hover:bg-white/95 disabled:opacity-60"
                    >
                      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                      {configured ? "Update password" : "Add password"}
                    </button>
                    {!configured && (
                      <button
                        type="button"
                        onClick={remindLater}
                        className="w-full rounded-xl border border-white/18 bg-white/10 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/16"
                      >
                        Remind me later
                      </button>
                    )}
                    <p className="text-center text-xs text-white/50">
                      Later you can use{" "}
                      <Link
                        href="/portal-login"
                        className="font-semibold text-cyan-200 underline-offset-2 hover:text-white hover:underline"
                      >
                        Portal sign in
                      </Link>{" "}
                      or{" "}
                      <Link
                        href="/face-login"
                        className="font-semibold text-cyan-200 underline-offset-2 hover:text-white hover:underline"
                      >
                        Face login
                      </Link>
                      .
                    </p>
                  </form>
                </>
              )}

              {step === "success" && (
                <div className="text-center">
                  <CheckCircle2
                    className="mx-auto h-14 w-14 text-emerald-300 drop-shadow-[0_0_14px_rgba(52,211,153,0.35)]"
                    aria-hidden
                  />
                  <h2
                    id="backup-pw-title"
                    className="mt-4 text-xl font-semibold tracking-tight text-white sm:text-2xl"
                  >
                    You&apos;re set
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-white/72">
                    Use these on the{" "}
                    <Link
                      href="/portal-login"
                      className="font-semibold text-cyan-200 underline-offset-2 hover:underline"
                    >
                      Portal sign-in
                    </Link>{" "}
                    page with your new password (or continue with Face login):
                  </p>
                  <div className="mt-6 space-y-3 rounded-2xl border border-emerald-400/25 bg-black/30 p-4 text-left backdrop-blur-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-200/85">
                          Email
                        </div>
                        <div className="mt-1 break-all font-mono text-[13px] font-medium text-white">
                          {user.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText("Email", user.email)}
                        className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/18"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                    <div className="border-t border-white/10 pt-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-200/85">
                            Username
                          </div>
                          <div className="mt-1 font-mono text-[13px] font-medium text-white">{user.username}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText("Username", user.username)}
                          className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/18"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onGotIt}
                    className="btn mt-6 inline-flex w-full items-center justify-center rounded-xl border border-white/20 bg-white px-4 py-3 text-sm font-semibold text-nydrax-ink shadow-md hover:bg-white/95"
                  >
                    Got it
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
