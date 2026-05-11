"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { toast } from "sonner";
import { Camera } from "lucide-react";
import {
  scheduledClassSubject,
  formatScheduleTime,
  WEEKDAY_LABELS,
} from "@/lib/scheduling";
import { dateStrInTimeZone } from "@/lib/faceAttendanceSchedule";
import { useTeacherLiveSession } from "@/components/portal/TeacherLiveSessionContext";
import { useFinalizeEndedFaceSessions } from "@/hooks/useFinalizeEndedFaceSessions";
import {
  isTeacherLiveMonitorPath,
  TEACHER_LIVE_MONITOR_PATH,
} from "@/lib/portalNav";

const LIVE_MONITOR_PATH = TEACHER_LIVE_MONITOR_PATH;

/**
 * Teachers: when a scheduled class slot is active, jump to Live Monitor (classroom camera).
 * Finalize face-lecture sessions when the bell window ends (backend autotick still runs).
 */
export function TeacherAttendanceOrchestrator() {
  const {
    isTeacher,
    faBackend,
    slotTz,
    activeSlot,
  } = useTeacherLiveSession();
  const pathname = usePathname();
  const router = useRouter();
  useFinalizeEndedFaceSessions();

  useEffect(() => {
    if (!isTeacher || !activeSlot) return;
    const slotId = activeSlot.id;
    const dateStr = dateStrInTimeZone(new Date(), slotTz);
    const key = `sms-class-live-${slotId}-${dateStr}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    toast.success(
      "Class started — opening Live Monitor with your scheduled classroom camera.",
      { duration: 6000 },
    );
  }, [isTeacher, activeSlot, slotTz]);

  useEffect(() => {
    if (
      !isTeacher ||
      !activeSlot ||
      faBackend?.backend_camera_ticks !== false ||
      faBackend?.live_monitor_client_ticks === true
    )
      return;
    const dateStr = dateStrInTimeZone(new Date(), slotTz);
    const key = `sms-autotick-off-${activeSlot.id}-${dateStr}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    toast.warning(
      "Server face attendance autotick is off — enable FACE_LECTURE_AUTOTICK or rely on manual capture.",
      { duration: 8000 },
    );
  }, [
    isTeacher,
    activeSlot?.id,
    faBackend?.backend_camera_ticks,
    faBackend?.live_monitor_client_ticks,
    slotTz,
  ]);

  /** Primary redirect before paint. */
  useLayoutEffect(() => {
    if (!isTeacher || !activeSlot) return;
    if (isTeacherLiveMonitorPath(pathname)) return;
    router.replace(LIVE_MONITOR_PATH);
  }, [isTeacher, activeSlot, pathname, router]);

  /** Backup: some clients defer navigation; retry next tick. */
  useEffect(() => {
    if (!isTeacher || !activeSlot) return;
    if (isTeacherLiveMonitorPath(pathname)) return;
    const id = window.setTimeout(() => {
      router.replace(LIVE_MONITOR_PATH);
    }, 0);
    return () => window.clearTimeout(id);
  }, [isTeacher, activeSlot, pathname, router]);

  if (!isTeacher || !activeSlot) return null;
  if (isTeacherLiveMonitorPath(pathname)) return null;

  const label = `${WEEKDAY_LABELS[activeSlot.day_of_week]} · ${formatScheduleTime(activeSlot.start_time)}–${formatScheduleTime(activeSlot.end_time)} · ${scheduledClassSubject(activeSlot)}`;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
      <div className="flex min-w-0 items-center gap-2">
        <Camera className="h-5 w-5 shrink-0 text-amber-300" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold text-amber-50">Class in session</p>
          <p className="truncate text-xs text-amber-200/90">{label}</p>
        </div>
      </div>
      <Link
        href={LIVE_MONITOR_PATH}
        className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-gray-900 hover:bg-amber-400"
      >
        Open Live Monitor
      </Link>
    </div>
  );
}
