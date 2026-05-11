"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { pickActiveSlot } from "@/lib/faceAttendanceSchedule";
import { fetchAllPaginated } from "@/lib/scheduling";
import type { ScheduledClass } from "@/lib/types";
import { useAuthStore } from "@/store/auth";

export type TeacherLiveSessionValue = {
  isTeacher: boolean;
  classes: ScheduledClass[];
  faBackend:
    | {
        backend_camera_ticks?: boolean;
        live_monitor_client_ticks?: boolean;
        slot_timezone?: string;
        face_attendance_smart_clock?: boolean;
        face_attendance_anchor_on_first_tick?: boolean;
        face_attendance_idle_gap_start_seconds?: number;
        face_attendance_idle_gap_buffer_seconds?: number;
      }
    | undefined;
  slotTz: string | null;
  activeSlot: ScheduledClass | null;
  clock: Date;
};

const TeacherLiveSessionContext = createContext<TeacherLiveSessionValue | null>(
  null,
);

/**
 * One shared clock + schedule polls so “class started” is detected on time and
 * Live Monitor redirect / sidebar stay in sync.
 */
export function TeacherLiveSessionProvider({ children }: { children: ReactNode }) {
  const role = useAuthStore((s) => s.user?.role);
  const isTeacher = role === "teacher";
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    if (!isTeacher) return;
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, [isTeacher]);

  const { data: classes = [] } = useQuery({
    queryKey: ["scheduled-classes-all"],
    queryFn: () =>
      fetchAllPaginated<ScheduledClass>("/scheduling/scheduled-classes/"),
    enabled: isTeacher,
    staleTime: 30_000,
    /** Pick up the bell window without waiting for a manual refresh. */
    refetchInterval: isTeacher ? 15_000 : false,
    refetchOnWindowFocus: isTeacher,
  });

  const { data: faBackend } = useQuery({
    queryKey: ["face-lecture-backend-settings"],
    queryFn: async () => {
      const { data } = await api.get<{
        backend_camera_ticks: boolean;
        live_monitor_client_ticks?: boolean;
        slot_timezone?: string;
        face_attendance_smart_clock?: boolean;
        face_attendance_anchor_on_first_tick?: boolean;
        face_attendance_idle_gap_start_seconds?: number;
        face_attendance_idle_gap_buffer_seconds?: number;
      }>("/attendance/face-lectures/backend-settings/");
      return data;
    },
    enabled: isTeacher,
    staleTime: 60_000,
    refetchInterval: isTeacher ? 90_000 : false,
    refetchOnWindowFocus: isTeacher,
  });

  const slotTz = faBackend?.slot_timezone ?? null;

  const activeSlot = useMemo(
    () => (isTeacher ? pickActiveSlot(classes, clock, slotTz) : null),
    [isTeacher, classes, clock, slotTz],
  );

  const value = useMemo(
    (): TeacherLiveSessionValue => ({
      isTeacher,
      classes,
      faBackend,
      slotTz,
      activeSlot,
      clock,
    }),
    [isTeacher, classes, faBackend, slotTz, activeSlot, clock],
  );

  return (
    <TeacherLiveSessionContext.Provider value={value}>
      {children}
    </TeacherLiveSessionContext.Provider>
  );
}

export function useTeacherLiveSession(): TeacherLiveSessionValue {
  const v = useContext(TeacherLiveSessionContext);
  if (!v) {
    throw new Error("useTeacherLiveSession must be used within TeacherLiveSessionProvider");
  }
  return v;
}

/**
 * Returns the shared teacher live session when wrapped by {@link TeacherLiveSessionProvider}
 * (teacher portal). Returns `null` elsewhere (e.g. admin Live Monitor) so hooks can no-op.
 */
export function useOptionalTeacherLiveSession(): TeacherLiveSessionValue | null {
  return useContext(TeacherLiveSessionContext);
}
