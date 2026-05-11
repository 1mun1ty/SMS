"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type {
  FaceLectureSessionDetail,
  RosterRow,
  ScheduledClass,
} from "@/lib/types";
import {
  WEEKDAY_LABELS,
  formatScheduleTime,
  scheduledClassSubject,
} from "@/lib/scheduling";
import { localDateStr } from "@/lib/faceAttendanceSchedule";
import { useAuthStore } from "@/store/auth";

export default function ScheduledClassDetailPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params?.id as string;
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (role === "student") router.replace("/portal");
  }, [role, router]);

  const { data: row, isLoading } = useQuery({
    queryKey: ["scheduled-class", id],
    queryFn: async () => {
      const { data } = await api.get<ScheduledClass>(
        `/scheduling/scheduled-classes/${id}/`,
      );
      return data;
    },
    enabled: role === "teacher" && Boolean(id),
  });

  const { data: roster, isLoading: rosterLoading } = useQuery({
    queryKey: ["scheduled-class-roster", id],
    queryFn: async () => {
      const { data } = await api.get<RosterRow[]>(
        `/scheduling/scheduled-classes/${id}/roster/`,
      );
      return data;
    },
    enabled: role === "teacher" && Boolean(id),
  });

  const defaultSessionDate = useMemo(() => {
    const q = searchParams.get("sessionDate");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    return localDateStr(new Date());
  }, [searchParams]);

  const [sessionDate, setSessionDate] = useState(defaultSessionDate);

  useEffect(() => {
    const q = searchParams.get("sessionDate");
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) setSessionDate(q);
  }, [searchParams]);

  const { data: faceWrap, isLoading: faceLoading } = useQuery({
    queryKey: ["scheduled-class-face", id, sessionDate],
    queryFn: async () => {
      const { data } = await api.get<{ session: FaceLectureSessionDetail | null }>(
        `/scheduling/scheduled-classes/${id}/face-attendance/`,
        { params: { session_date: sessionDate } },
      );
      return data;
    },
    enabled: role === "teacher" && Boolean(id),
  });

  if (role === "student") return null;

  return (
    <div>
      <Link
        href="/portal/classes"
        className="mb-6 inline-flex items-center gap-2 text-sm text-brand-700 hover:underline dark:text-brand-300"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to schedule
      </Link>

      {isLoading || !row ? (
        <p className="text-gray-500">Loading…</p>
      ) : (
        <>
          <h1 className="text-2xl font-bold">{scheduledClassSubject(row)}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {WEEKDAY_LABELS[row.day_of_week]} ·{" "}
            {formatScheduleTime(row.start_time)}–
            {formatScheduleTime(row.end_time)} · Room {row.room_detail.code}
          </p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Section {row.section_detail.label}:{" "}
            {row.section_detail.department} {row.section_detail.program}, batch{" "}
            {row.section_detail.batch_year} {row.section_detail.season}, semester{" "}
            {row.section_detail.semester}
          </p>

          <h2 className="mt-10 text-lg font-semibold">Roster</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Students assigned to{" "}
            <strong>
              Section {row.section_detail.label} ({row.section_detail.program},
              batch {row.section_detail.batch_year})
            </strong>{" "}
            ({roster?.length ?? 0}). This is not the full student directory—only
            rows whose enrollment section matches this class appear here.
          </p>

          <div className="mt-4 card overflow-hidden p-0">
            <table className="min-w-full divide-y dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr className="text-left text-xs font-semibold uppercase text-gray-500">
                  <th className="px-6 py-3">Roll #</th>
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Email</th>
                </tr>
              </thead>
              <tbody className="divide-y text-sm dark:divide-gray-800">
                {rosterLoading ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-6 text-center text-gray-500">
                      Loading…
                    </td>
                  </tr>
                ) : (roster ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-6 text-center text-gray-500">
                      <p>No students linked to this section yet.</p>
                      <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
                        In Admin → Students, each learner must have the same
                        department, program, batch, season, and semester as above,
                        and be assigned to this section (or saved so auto-assign
                        picks a section in this cohort). Students on other programs
                        (e.g. BSCS vs BSE) never appear on this roster.
                      </p>
                    </td>
                  </tr>
                ) : (
                  roster?.map((s) => (
                    <tr key={s.id}>
                      <td className="px-6 py-4 font-mono text-xs">{s.roll_number}</td>
                      <td className="px-6 py-4">
                        {s.first_name} {s.last_name}
                      </td>
                      <td className="px-6 py-4 text-gray-600 dark:text-gray-400">
                        {s.email}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <h2 className="mt-10 text-lg font-semibold">Face attendance (this class)</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Present / absent come from the face-lecture session for the calendar day you pick — not
            from the enrollment roster alone. During class, teachers should keep{" "}
            <Link href="/portal/monitoring" className="text-brand-700 hover:underline dark:text-brand-300">
              Live Monitor
            </Link>{" "}
            open so face ticks run (browser webcam snapshots and server-pull cameras). If no ticks
            run during the slot, everyone stays at 0s and shows absent after finalize.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="text-sm text-gray-600 dark:text-gray-400" htmlFor="fa-session-date">
              Session date
            </label>
            <input
              id="fa-session-date"
              type="date"
              className="input max-w-xs"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
            />
          </div>

          <div className="mt-4 card overflow-hidden p-0">
            {faceLoading ? (
              <p className="px-6 py-6 text-center text-gray-500">Loading attendance…</p>
            ) : !faceWrap?.session ? (
              <p className="px-6 py-6 text-center text-gray-500">
                No face attendance session for <strong>{sessionDate}</strong> yet.
              </p>
            ) : (
              <>
                <div className="border-b border-gray-100 bg-gray-50 px-6 py-3 text-sm dark:border-gray-800 dark:bg-gray-900">
                  <span className="font-medium text-gray-800 dark:text-gray-200">
                    Session #{faceWrap.session.id}
                  </span>
                  <span className="text-gray-500"> · {faceWrap.session.status}</span>
                  <span className="text-gray-500">
                    {" "}
                    · Started {new Date(faceWrap.session.started_at).toLocaleString()}
                  </span>
                  {faceWrap.session.ended_at ? (
                    <span className="text-gray-500">
                      {" "}
                      · Ended {new Date(faceWrap.session.ended_at).toLocaleString()}
                    </span>
                  ) : null}
                </div>
                <table className="min-w-full divide-y dark:divide-gray-800">
                  <thead className="bg-gray-50 dark:bg-gray-900">
                    <tr className="text-left text-xs font-semibold uppercase text-gray-500">
                      <th className="px-6 py-3">Roll #</th>
                      <th className="px-6 py-3">Name</th>
                      <th className="px-6 py-3">Recognized (s)</th>
                      <th className="px-6 py-3">Attendance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-sm dark:divide-gray-800">
                    {[...(faceWrap.session.presences ?? [])]
                      .sort((a, b) => a.roll_number.localeCompare(b.roll_number))
                      .map((p) => (
                        <tr key={p.id}>
                          <td className="px-6 py-4 font-mono text-xs">{p.roll_number}</td>
                          <td className="px-6 py-4">{p.full_name}</td>
                          <td className="px-6 py-4">{p.recognized_seconds.toFixed(0)}</td>
                          <td className="px-6 py-4">
                            {p.finalized_present === null ? (
                              <span className="text-amber-600 dark:text-amber-400">In progress</span>
                            ) : p.finalized_present ? (
                              <span className="text-emerald-600 dark:text-emerald-400">Present</span>
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400">Absent</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
