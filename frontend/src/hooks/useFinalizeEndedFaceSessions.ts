"use client";

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { fetchAllPaginated } from "@/lib/scheduling";
import type { FaceLectureSessionDetail } from "@/lib/types";
import { useTeacherLiveSession } from "@/components/portal/TeacherLiveSessionContext";
import { isFaceLectureBellWindowActive } from "@/lib/faceAttendanceSchedule";

/**
 * When the scheduled bell window ends, finalize ACTIVE face-lecture sessions so they
 * appear on the Attendance page. Does not depend on the schedule list being loaded
 * (uses each session’s `summary` from the API).
 */
export function useFinalizeEndedFaceSessions() {
  const { isTeacher, slotTz, clock } = useTeacherLiveSession();
  const qc = useQueryClient();
  const finalizingRef = useRef<Set<number>>(new Set());

  const { data: activeSessions = [] } = useQuery({
    queryKey: ["face-lectures-active"],
    queryFn: () =>
      fetchAllPaginated<FaceLectureSessionDetail>(
        "/attendance/face-lectures/?status=active",
      ),
    enabled: isTeacher,
    refetchInterval: 12_000,
  });

  /* `clock.getMinutes()` would miss sub-minute bell ends (e.g. slot ends :38 while still minute 38). */
  useEffect(() => {
    if (!isTeacher || !activeSessions.length) return;
    const now = new Date();
    for (const s of activeSessions) {
      if (s.status !== "active") continue;
      if (isFaceLectureBellWindowActive(s.summary, now, slotTz)) continue;
      if (finalizingRef.current.has(s.id)) continue;
      finalizingRef.current.add(s.id);
      void (async () => {
        try {
          await api.post(`/attendance/face-lectures/${s.id}/finalize/`);
          await qc.invalidateQueries({ queryKey: ["face-lectures-active"] });
          await qc.invalidateQueries({ queryKey: ["face-lectures-history"] });
          await qc.invalidateQueries({ queryKey: ["face-lecture-session", s.id] });
          await qc.invalidateQueries({
            predicate: (q) =>
              Array.isArray(q.queryKey) && q.queryKey[0] === "scheduled-class-face",
          });
          await qc.invalidateQueries({ queryKey: ["attendance-page"] });
        } catch {
          /* avoid toast spam */
        } finally {
          finalizingRef.current.delete(s.id);
        }
      })();
    }
  }, [isTeacher, activeSessions, qc, clock.getTime(), slotTz]);
}
