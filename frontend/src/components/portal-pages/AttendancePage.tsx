"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { fetchAllPaginated } from "@/lib/scheduling";
import type { FaceLectureSessionDetail } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { useTeacherLiveSession } from "@/components/portal/TeacherLiveSessionContext";
import { isFaceLectureBellWindowActive } from "@/lib/faceAttendanceSchedule";

interface AttendanceSession {
  id: number;
  course_detail: { code: string; name: string };
  date: string;
  start_time: string;
  records_count: number;
}

function faceSessionStatusDisplay(
  s: FaceLectureSessionDetail,
  now: Date,
  slotTz: string | null,
): { label: string; sub?: string } {
  if (s.status === "finalized") {
    return { label: "Finalized" };
  }
  if (s.status === "cancelled") {
    return { label: "Cancelled" };
  }
  if (s.status === "active") {
    const inBell = isFaceLectureBellWindowActive(s.summary, now, slotTz);
    if (inBell) {
      return {
        label: "Active",
        sub: "Class period in progress — roster updates until the bell ends.",
      };
    }
    return {
      label: "Saving roster",
      sub: "Period ended — finalizing attendance (appears as Finalized in a moment).",
    };
  }
  return { label: s.status };
}

export default function AttendancePage() {
  const role = useAuthStore((s) => s.user?.role);
  const { slotTz, clock } = useTeacherLiveSession();
  const now = clock;

  const { data, isLoading } = useQuery({
    queryKey: ["attendance-sessions"],
    queryFn: async () => {
      const { data } = await api.get<{ results: AttendanceSession[] }>(
        "/attendance/sessions/",
      );
      return data;
    },
  });

  const { data: faceSessions = [], isLoading: faceLoading } = useQuery({
    queryKey: ["attendance-page", "face-lectures-history"],
    queryFn: () =>
      fetchAllPaginated<FaceLectureSessionDetail>("/attendance/face-lectures/"),
    enabled: role === "teacher",
    staleTime: 15_000,
    refetchInterval: role === "teacher" ? 20_000 : false,
  });

  const faceRows = useMemo(() => {
    const rows = faceSessions.filter((s) => s.status !== "cancelled");
    return [...rows].sort((a, b) => {
      const da = a.session_date.localeCompare(b.session_date);
      if (da !== 0) return -da;
      return new Date(b.started_at).getTime() - new Date(a.started_at).getTime();
    });
  }, [faceSessions]);

  const finalizedCount = faceRows.filter((s) => s.status === "finalized").length;

  return (
    <div>
      <h1 className="text-2xl font-bold">Attendance</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        After each class period ends, recognition-based attendance appears below (including rows
        still saving right after the bell). Live monitoring runs on the{" "}
        <Link
          href="/portal/monitoring"
          className="font-medium text-brand-600 hover:underline dark:text-brand-400"
        >
          Live Monitor
        </Link>{" "}
        tab during the scheduled slot.
      </p>

      {role === "teacher" ? (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Class attendance (face recognition)
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Sessions finalize automatically when the bell window ends. Refresh if a row stays on
            &quot;Saving roster&quot; for more than a minute — or reopen this page.
          </p>

          <div className="mt-4 card overflow-hidden p-0">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr className="text-left text-xs font-semibold uppercase text-gray-500">
                  <th className="px-6 py-3">Class</th>
                  <th className="px-6 py-3">Date</th>
                  <th className="px-6 py-3">Section</th>
                  <th className="px-6 py-3">Room</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
                {faceLoading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-6 text-center text-gray-500">
                      Loading…
                    </td>
                  </tr>
                ) : faceRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-6 text-center text-gray-500">
                      No face attendance sessions yet. They appear after a scheduled class runs with
                      face attendance enabled.
                    </td>
                  </tr>
                ) : (
                  faceRows.map((s) => {
                    const disp = faceSessionStatusDisplay(s, now, slotTz);
                    const canOpenRoster =
                      s.status === "finalized" ||
                      (s.status === "active" &&
                        !isFaceLectureBellWindowActive(s.summary, now, slotTz));
                    return (
                      <tr key={s.id}>
                        <td className="px-6 py-4 font-medium text-gray-900 dark:text-gray-100">
                          {s.summary.subject}
                        </td>
                        <td className="px-6 py-4 text-gray-600 dark:text-gray-300">
                          {s.session_date}
                        </td>
                        <td className="px-6 py-4">{s.summary.section_label}</td>
                        <td className="px-6 py-4">{s.summary.room_code}</td>
                        <td className="px-6 py-4">
                          <span className="capitalize text-gray-900 dark:text-gray-100">
                            {disp.label}
                          </span>
                          {disp.sub ? (
                            <span className="mt-0.5 block text-xs font-normal text-gray-500 dark:text-gray-400">
                              {disp.sub}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {canOpenRoster ? (
                            <Link
                              href={`/portal/classes/${s.scheduled_class}?sessionDate=${encodeURIComponent(s.session_date)}`}
                              className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                            >
                              View roster
                            </Link>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!faceLoading && finalizedCount > 0 ? (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              {finalizedCount} finalized session{finalizedCount === 1 ? "" : "s"} — present/absent
              uses face presence time vs class duration.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className={role === "teacher" ? "mt-12" : "mt-8"}>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Manual attendance sessions
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Legacy session-based records (course attendance).
        </p>

        <div className="mt-4 card overflow-hidden p-0">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
            <thead className="bg-gray-50 dark:bg-gray-900">
              <tr className="text-left text-xs font-semibold uppercase text-gray-500">
                <th className="px-6 py-3">Course</th>
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Time</th>
                <th className="px-6 py-3">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-center text-gray-500">
                    Loading…
                  </td>
                </tr>
              ) : (data?.results ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-center text-gray-500">
                    No sessions scheduled.
                  </td>
                </tr>
              ) : (
                data?.results.map((s) => (
                  <tr key={s.id}>
                    <td className="px-6 py-4 font-medium">
                      {s.course_detail.code} — {s.course_detail.name}
                    </td>
                    <td className="px-6 py-4">{s.date}</td>
                    <td className="px-6 py-4">{s.start_time}</td>
                    <td className="px-6 py-4">{s.records_count}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
