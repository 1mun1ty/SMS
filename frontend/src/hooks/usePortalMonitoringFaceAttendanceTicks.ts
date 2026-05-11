"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  cameraSupportsServerPull,
  dateStrInTimeZone,
  isSlotActive,
  slotNeedsBrowserWebcam,
} from "@/lib/faceAttendanceSchedule";
import { captureLiveMonitorAttendanceBlob } from "@/lib/liveMonitorFaceCapture";
import { fetchAllPaginated } from "@/lib/scheduling";
import type { FaceLectureSessionDetail } from "@/lib/types";
import { useOptionalManualTagCredit } from "@/components/portal/ManualTagCreditContext";
import { useOptionalTeacherLiveSession } from "@/components/portal/TeacherLiveSessionContext";
import { isTeacherLiveMonitorPath } from "@/lib/portalNav";

const TICK_MS = 4000;

/**
 * Live Monitor shows recognition overlays but does not advance roster attendance by itself.
 * When `FACE_LECTURE_AUTOTICK` is off, the server never pulls camera frames for attendance —
 * this hook POSTs `tick_camera` on an interval so recognized seconds still accumulate.
 *
 * When `live_monitor_client_ticks` is true, the backend skips the autotick daemon even if
 * `FACE_LECTURE_AUTOTICK` is true — only this hook (and Face attendance uploads for webcams)
 * advances roster seconds for server-pull cameras.
 *
 * Session rows are created here if missing.
 *
 * **Browser webcam (no server URL):** snapshots the marked Live Monitor tile every interval and
 * POSTs multipart `tick` (same pipeline as server `tick_camera`).
 */
const TICK_FAIL_TOAST_COOLDOWN_MS = 45_000;

function isBenignFaceSessionEnded(err: unknown): boolean {
  const ax = err as AxiosError<{ detail?: string; error?: string }>;
  if (ax.response?.status !== 400) return false;
  const body = ax.response.data;
  const msg = `${body?.detail ?? ""} ${body?.error ?? ""}`.toLowerCase();
  return msg.includes("not active") || msg.includes("session is not");
}

export function usePortalMonitoringFaceAttendanceTicks() {
  const pathname = usePathname();
  const qc = useQueryClient();
  const adminClockFallback = useRef(new Date());
  const liveSession = useOptionalTeacherLiveSession();
  const isTeacher = liveSession?.isTeacher ?? false;
  const faBackend = liveSession?.faBackend;
  const slotTz = liveSession?.slotTz ?? null;
  const activeSlot = liveSession?.activeSlot ?? null;
  const clock = liveSession?.clock ?? adminClockFallback.current;
  const getManualCreditStudentIds = useOptionalManualTagCredit();
  const creatingRef = useRef(false);
  const lastTickFailToastRef = useRef(0);

  const portalLive =
    isTeacher &&
    isTeacherLiveMonitorPath(pathname);

  const inBell =
    portalLive &&
    !!activeSlot &&
    isSlotActive(activeSlot, clock, slotTz);

  const sessionDate = dateStrInTimeZone(clock, slotTz);
  const cam = activeSlot?.classroom_camera_detail;
  const canServerPull = cam ? cameraSupportsServerPull(cam) : false;

  /**
   * Advance roster seconds from Live Monitor when the background autotick daemon is not running:
   * `FACE_LECTURE_AUTOTICK=false`, or `FACE_LECTURE_LIVE_MONITOR_CLIENT_TICKS=true` (daemon skipped;
   * ticks come from this hook so opening Live Monitor does not double-count with the server loop).
   */
  const daemonRuns =
    faBackend?.backend_camera_ticks !== false &&
    faBackend?.live_monitor_client_ticks !== true;
  const clientTicksEnabled = !daemonRuns;

  const { data: activeForClass = [], isLoading, refetch } = useQuery({
    queryKey: ["monitoring-face-session", activeSlot?.id ?? 0, sessionDate],
    queryFn: () =>
      fetchAllPaginated<FaceLectureSessionDetail>(
        `/attendance/face-lectures/?status=active&scheduled_class=${activeSlot!.id}`,
      ),
    enabled: inBell && !!activeSlot?.id,
  });

  const session =
    activeForClass.find((s) => s.session_date === sessionDate) ??
    activeForClass[0] ??
    null;

  const shouldClientTickCamera =
    inBell && canServerPull && clientTicksEnabled;

  const webcamLiveMonitorTick =
    portalLive &&
    inBell &&
    !!session?.id &&
    !!activeSlot &&
    slotNeedsBrowserWebcam(activeSlot);

  useEffect(() => {
    if (!inBell || !activeSlot || isLoading || session || creatingRef.current)
      return;
    creatingRef.current = true;
    void (async () => {
      try {
        await api.post("/attendance/face-lectures/", {
          scheduled_class: activeSlot.id,
          session_date: sessionDate,
        });
        await qc.invalidateQueries({ queryKey: ["face-lectures-active"] });
        await qc.invalidateQueries({
          queryKey: ["attendance-page", "face-lectures-history"],
        });
      } catch {
        /* duplicate active session returns 400 — refetch to pick it up */
      }
      try {
        await refetch();
      } finally {
        creatingRef.current = false;
      }
    })();
  }, [inBell, activeSlot, isLoading, session, sessionDate, qc, refetch]);

  useEffect(() => {
    if (!shouldClientTickCamera || !session?.id) return;
    const delta = TICK_MS / 1000;
    const run = () => {
      const manual_credit_student_ids = getManualCreditStudentIds();
      void api
        .post(`/attendance/face-lectures/${session.id}/tick_camera/`, {
          delta_seconds: delta,
          manual_credit_student_ids,
        })
        .then(() => {
          void qc.invalidateQueries({
            queryKey: ["face-lecture-roster-progress"],
          });
        })
        .catch((err: unknown) => {
          if (isBenignFaceSessionEnded(err)) return;
          const ax = err as AxiosError<{ detail?: string }>;
          const detail =
            ax.response?.data?.detail ?? ax.message ?? "tick_camera failed";
          console.warn("[face attendance] tick_camera:", detail);
          const now = Date.now();
          if (now - lastTickFailToastRef.current >= TICK_FAIL_TOAST_COOLDOWN_MS) {
            lastTickFailToastRef.current = now;
            toast.error(`Face attendance (camera tick): ${detail}`, {
              id: "face-tick-camera-error",
              duration: 12_000,
            });
          }
        });
    };
    run();
    const id = window.setInterval(run, TICK_MS);
    return () => window.clearInterval(id);
  }, [shouldClientTickCamera, session?.id, qc, getManualCreditStudentIds]);

  /** Browser / in-page feeds: upload JPEG from the marked classroom tile (same API as Face page). */
  useEffect(() => {
    if (!webcamLiveMonitorTick || !session?.id) return;
    const delta = TICK_MS / 1000;
    const sid = session.id;
    const run = async () => {
      const blob = await captureLiveMonitorAttendanceBlob();
      if (!blob) return;
      const fd = new FormData();
      fd.append("image", blob, "frame.jpg");
      fd.append("delta_seconds", String(delta));
      fd.append(
        "manual_credit_student_ids",
        JSON.stringify(getManualCreditStudentIds()),
      );
      try {
        await api.post(`/attendance/face-lectures/${sid}/tick/`, fd);
        await qc.invalidateQueries({
          queryKey: ["face-lecture-roster-progress"],
        });
      } catch (err: unknown) {
        if (isBenignFaceSessionEnded(err)) return;
        const ax = err as AxiosError<{ detail?: string; error?: string }>;
        const detail =
          ax.response?.data?.detail ??
          ax.response?.data?.error ??
          ax.message ??
          "face tick (webcam) failed";
        console.warn("[face attendance] tick webcam:", detail);
        const nowMs = Date.now();
        if (nowMs - lastTickFailToastRef.current >= TICK_FAIL_TOAST_COOLDOWN_MS) {
          lastTickFailToastRef.current = nowMs;
          toast.error(`Face attendance (Live Monitor webcam): ${detail}`, {
            id: "face-tick-webcam-lm-error",
            duration: 12_000,
          });
        }
      }
    };
    void run();
    const id = window.setInterval(() => void run(), TICK_MS);
    return () => window.clearInterval(id);
  }, [webcamLiveMonitorTick, session?.id, qc, getManualCreditStudentIds]);

  /** While autotick pulls frames, send teacher-tag credits only (no second tick_camera). */
  useEffect(() => {
    if (!portalLive || !inBell || !session?.id || !daemonRuns) return;
    const delta = TICK_MS / 1000;
    const run = () => {
      const student_ids = getManualCreditStudentIds();
      if (!student_ids.length) return;
      void api
        .post(`/attendance/face-lectures/${session.id}/tick_manual/`, {
          delta_seconds: delta,
          student_ids,
        })
        .then(() => {
          void qc.invalidateQueries({
            queryKey: ["face-lecture-roster-progress"],
          });
        })
        .catch((err: unknown) => {
          if (isBenignFaceSessionEnded(err)) return;
          const ax = err as AxiosError<{ detail?: string }>;
          const detail =
            ax.response?.data?.detail ?? ax.message ?? "tick_manual failed";
          console.warn("[face attendance] tick_manual:", detail);
          const nowMs = Date.now();
          if (nowMs - lastTickFailToastRef.current >= TICK_FAIL_TOAST_COOLDOWN_MS) {
            lastTickFailToastRef.current = nowMs;
            toast.error(`Face attendance (tag credits): ${detail}`, {
              id: "face-tick-manual-error",
              duration: 12_000,
            });
          }
        });
    };
    run();
    const id = window.setInterval(run, TICK_MS);
    return () => window.clearInterval(id);
  }, [portalLive, inBell, session?.id, daemonRuns, qc, getManualCreditStudentIds]);
}
