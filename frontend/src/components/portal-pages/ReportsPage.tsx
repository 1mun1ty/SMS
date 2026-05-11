"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";
import { clsx } from "clsx";
import { api } from "@/lib/api";
import type {
  DashboardStats,
  TeacherAttendanceAnalytics,
  TeacherSubjectSectionLecture,
} from "@/lib/types";
import { useAuthStore } from "@/store/auth";

const ADMIN_PIE_COLORS = ["#16a34a", "#f59e0b", "#dc2626"];
const LOW_ATTENDANCE_THRESHOLD = 50;

type SubjectAgg = {
  title: string;
  lectureSessions: number;
  present: number;
  absent: number;
  slots: TeacherSubjectSectionLecture[];
};

function buildSubjectAggregates(
  rows: TeacherSubjectSectionLecture[],
): SubjectAgg[] {
  const m = new Map<string, SubjectAgg>();
  for (const row of rows) {
    const k = row.subject_title;
    if (!m.has(k)) {
      m.set(k, {
        title: k,
        lectureSessions: 0,
        present: 0,
        absent: 0,
        slots: [],
      });
    }
    const a = m.get(k)!;
    a.lectureSessions += row.lecture_count;
    a.present += row.slot_face_present;
    a.absent += row.slot_face_absent;
    a.slots.push(row);
  }
  return [...m.values()].sort((x, y) => x.title.localeCompare(y.title));
}

function groupBySection(rows: TeacherSubjectSectionLecture[]) {
  const map = new Map<number, TeacherSubjectSectionLecture[]>();
  for (const r of rows) {
    const sid = r.section_id ?? 0;
    if (!map.has(sid)) map.set(sid, []);
    map.get(sid)!.push(r);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.slot_summary.localeCompare(b.slot_summary));
  }
  return [...map.entries()].sort(([a], [b]) => a - b);
}

function AttendanceRatioBar({
  present,
  absent,
  thin,
}: {
  present: number;
  absent: number;
  thin?: boolean;
}) {
  const total = present + absent;
  if (total === 0) {
    return (
      <div
        className={clsx(
          "w-full rounded-full bg-gray-200 dark:bg-gray-700",
          thin ? "h-1.5" : "h-2.5",
        )}
      />
    );
  }
  const pctPresent = (present / total) * 100;
  return (
    <div
      className={clsx(
        "flex w-full overflow-hidden rounded-full bg-red-500/90 dark:bg-red-700",
        thin ? "h-1.5" : "h-2.5",
      )}
      title={`${pctPresent.toFixed(1)}% present · ${(100 - pctPresent).toFixed(1)}% absent`}
    >
      <div
        className="h-full shrink-0 bg-green-500 transition-[width] dark:bg-green-600"
        style={{ width: `${pctPresent}%` }}
      />
    </div>
  );
}

function presentRatePercent(present: number, absent: number): number | null {
  const t = present + absent;
  if (t === 0) return null;
  return (present / t) * 100;
}

export default function ReportsPage() {
  const role = useAuthStore((s) => s.user?.role);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filterCourseId, setFilterCourseId] = useState("");
  const [filterSectionId, setFilterSectionId] = useState("");

  const analyticsParams = useMemo(() => {
    const p = new URLSearchParams();
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    if (filterCourseId) p.set("course_id", filterCourseId);
    if (filterSectionId) p.set("section_id", filterSectionId);
    const q = p.toString();
    return q ? `?${q}` : "";
  }, [dateFrom, dateTo, filterCourseId, filterSectionId]);

  const { data: dash, isLoading: dashLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const { data } = await api.get<DashboardStats>("/reports/dashboard/");
      return data;
    },
    enabled: role === "admin",
  });

  const { data: teacherReport, isLoading: teacherLoading } = useQuery({
    queryKey: ["teacher-attendance-analytics", analyticsParams],
    queryFn: async () => {
      const { data } = await api.get<TeacherAttendanceAnalytics>(
        `/reports/teacher/attendance/${analyticsParams}`,
      );
      return data;
    },
    enabled: role === "teacher",
  });

  const sectionOptions = useMemo(() => {
    if (!teacherReport?.teaching_assignments || !filterCourseId) return [];
    const cid = Number(filterCourseId);
    const row = teacherReport.teaching_assignments.find((a) => a.course_id === cid);
    return row?.sections ?? [];
  }, [teacherReport, filterCourseId]);

  const pieData = dash
    ? [
        { name: "Present", value: dash.attendance_breakdown.present },
        { name: "Late", value: dash.attendance_breakdown.late },
        { name: "Absent", value: dash.attendance_breakdown.absent },
      ]
    : [];

  const subjectAggregates = useMemo(() => {
    if (!teacherReport) return [];
    return buildSubjectAggregates(teacherReport.subject_section_lectures);
  }, [teacherReport]);

  const activeSubjectRows = useMemo(
    () =>
      subjectAggregates.filter(
        (a) => a.lectureSessions > 0 || a.present + a.absent > 0,
      ),
    [subjectAggregates],
  );

  if (role === "teacher") {
    const o = teacherReport?.overview;
    const fm = o?.face_student_marks;
    const faceTotal = fm ? fm.present + fm.absent : 0;
    const overallPresentPct =
      faceTotal > 0 ? (fm!.present / faceTotal) * 100 : null;
    const overallAbsentPct =
      faceTotal > 0 ? (fm!.absent / faceTotal) * 100 : null;

    const filteredSections = teacherReport
      ? teacherReport.section_summaries.filter(
          (s) => s.roster_students > 0 || s.finalized_lectures > 0,
        )
      : [];

    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          Reports
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          <span className="font-medium text-gray-700 dark:text-gray-300">
            Your report only
          </span>{" "}
          — face and manual numbers come from your weekly slots and attendance sessions you
          run; they never mix other teachers&apos; classes. After rows exist in{" "}
          <strong className="font-medium text-gray-700 dark:text-gray-300">
            Admin → Courses &amp; sections
          </strong>
          , counts and tables use <strong className="font-medium text-gray-700 dark:text-gray-300">only</strong> those
          assigned course+section pairs (and timetable slots that match them). With no
          assignments yet, scope uses your catalog courses, timetable, and enrollments.
          Changing filters reloads from the server.
        </p>

        <div className="mt-6 card py-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <div>
              <label className="label" htmlFor="report-course">
                Course
              </label>
              <select
                id="report-course"
                className="input"
                value={filterCourseId}
                onChange={(e) => {
                  setFilterCourseId(e.target.value);
                  setFilterSectionId("");
                }}
              >
                <option value="">All</option>
                {(teacherReport?.teaching_assignments ?? []).map((a) => (
                  <option key={a.course_id} value={String(a.course_id)}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="report-section">
                Section
              </label>
              <select
                id="report-section"
                className="input"
                disabled={!filterCourseId}
                value={filterSectionId}
                onChange={(e) => setFilterSectionId(e.target.value)}
              >
                <option value="">
                  {filterCourseId ? "All sections" : "Pick course first"}
                </option>
                {sectionOptions.map((s) => (
                  <option key={s.section_id} value={String(s.section_id)}>
                    Sec {s.label} ({s.roster_students})
                    {s.from_admin_assignment ? " · Admin" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label className="label">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="input"
              />
            </div>
            <div className="flex items-end">
              {(filterCourseId ||
                filterSectionId ||
                dateFrom ||
                dateTo) && (
                <button
                  type="button"
                  className="btn-secondary w-full"
                  onClick={() => {
                    setFilterCourseId("");
                    setFilterSectionId("");
                    setDateFrom("");
                    setDateTo("");
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {teacherReport?.uses_portal_assignments ? (
            <p className="mt-3 text-xs text-gray-600 dark:text-gray-300">
              Linked from admin:{" "}
              <span className="font-medium tabular-nums">
                {teacherReport.scope_meta?.portal_assignments_count ?? 0}
              </span>{" "}
              assignment(s) ·{" "}
              <span className="font-medium tabular-nums">
                {teacherReport.scope_meta?.courses_count ?? 0}
              </span>{" "}
              courses ·{" "}
              <span className="font-medium tabular-nums">
                {teacherReport.scope_meta?.sections_distinct_count ?? 0}
              </span>{" "}
              sections (before filters).
            </p>
          ) : (
            <p className="mt-3 text-xs text-amber-800 dark:text-amber-200/90">
              No teaching assignments yet. Add teacher + course + section under{" "}
              <strong>Admin → Courses &amp; sections</strong> (or Django Admin →
              Teaching assignments). Until then, scope uses timetable + enrollments only.
            </p>
          )}
        </div>

        {teacherLoading || !teacherReport ? (
          <div className="card mt-6 grid h-36 place-items-center text-sm text-gray-500 dark:text-gray-400">
            Loading…
          </div>
        ) : (
          <div className="mt-6 space-y-8">
            {o && fm && (
              <div className="card">
                <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                  Summary
                </h2>
                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  Face = finalized slots in range. Students = enrollments in scope
                  (filters apply).
                </p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Lectures
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                      {o.face_lecture_sessions}
                    </p>
                    <p className="text-xs text-gray-500">Finalized sessions</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Students
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                      {o.roster_students}
                    </p>
                    <p className="text-xs text-gray-500">In current scope</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Present
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-green-700 dark:text-green-400">
                      {overallPresentPct != null
                        ? `${overallPresentPct.toFixed(1)}%`
                        : "—"}
                    </p>
                    <p className="text-xs text-gray-500">
                      {fm.present} of {faceTotal} marks
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Absent
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-red-700 dark:text-red-400">
                      {overallAbsentPct != null
                        ? `${overallAbsentPct.toFixed(1)}%`
                        : "—"}
                    </p>
                    <p className="text-xs text-gray-500">
                      {fm.absent} of {faceTotal} marks
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 border-t border-gray-100 pt-4 dark:border-gray-800 sm:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Timetable slots
                    </p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                      {o.scheduled_slots}
                    </p>
                    <p className="text-xs text-gray-500">Weekly class rows</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Sections in scope
                    </p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                      {o.sections_in_scope ?? 0}
                    </p>
                    <p className="text-xs text-gray-500">Sections counted</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Your courses
                    </p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                      {o.courses_teaching ?? 0}
                    </p>
                    <p className="text-xs text-gray-500">
                      {teacherReport?.uses_portal_assignments
                        ? `Assigned courses (${o.courses_in_scope ?? 0})`
                        : `Catalog + timetable (${o.courses_in_scope ?? 0} courses)`}
                    </p>
                  </div>
                </div>
                {teacherReport.filters_applied &&
                  (teacherReport.filters_applied.course_id != null ||
                    teacherReport.filters_applied.section_id != null) && (
                    <p className="mt-3 text-xs font-medium text-brand-800 dark:text-brand-300">
                      Filtered view: course{" "}
                      {teacherReport.filters_applied.course_id ?? "—"} · section{" "}
                      {teacherReport.filters_applied.section_id ?? "—"}
                    </p>
                  )}
                <div className="mt-5">
                  <p className="mb-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                    Present vs absent (all face marks)
                  </p>
                  <AttendanceRatioBar present={fm.present} absent={fm.absent} />
                </div>
                {o.scheduled_slots === 0 &&
                  o.face_lecture_sessions === 0 &&
                  (o.courses_in_scope ?? 0) > 0 && (
                    <p className="mt-4 text-xs text-amber-900 dark:text-amber-200/90">
                      No weekly slots yet — add them under{" "}
                      <Link
                        href="/portal/classes"
                        className="font-semibold text-brand-700 underline dark:text-brand-400"
                      >
                        Schedule
                      </Link>{" "}
                      to run face attendance.
                    </p>
                  )}
                {o.manual_records.total > 0 ? (
                  <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
                    Manual marks in range: {o.manual_records.total}
                  </p>
                ) : null}
              </div>
            )}

            {(teacherReport.teaching_assignments ?? []).length > 0 && (
                <div className="card">
                  <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                    Courses & sections
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Section filter shows <span className="font-medium">· Admin</span> when
                    that pair was added in <strong>Admin → Courses &amp; sections</strong>{" "}
                    (or Django Admin teaching assignments).
                  </p>
                  <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
                    <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
                      <thead className="bg-gray-50 dark:bg-gray-900">
                        <tr className="text-left text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
                          <th className="px-3 py-2">Code</th>
                          <th className="px-3 py-2">Course</th>
                          <th className="px-3 py-2 text-center">Sec.</th>
                          <th className="px-3 py-2 text-right">Weekly slots</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-800 dark:bg-gray-950">
                        {teacherReport.teaching_assignments!.map((c) => (
                          <tr key={c.course_id}>
                            <td className="px-3 py-2 font-mono text-xs">
                              {c.code}
                            </td>
                            <td className="px-3 py-2">
                              {c.name}
                              {!c.catalog_instructor ? (
                                <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">
                                  (slots only)
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 text-center tabular-nums">
                              {c.section_count}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {c.scheduled_slots}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            {filteredSections.length > 0 && (
              <details className="group rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-950">
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-gray-800 marker:content-none dark:text-gray-200 [&::-webkit-details-marker]:hidden">
                  <span className="text-brand-700 group-open:text-brand-800 dark:text-brand-400">
                    Section breakdown
                  </span>
                  <span className="ml-2 text-xs font-normal text-gray-500">
                    ({filteredSections.length} section
                    {filteredSections.length === 1 ? "" : "s"} with roster or
                    lectures)
                  </span>
                </summary>
                <div className="grid gap-3 border-t border-gray-100 p-4 dark:border-gray-800 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredSections.map((s) => (
                    <div
                      key={s.section_id}
                      className="rounded-lg border border-gray-100 bg-gray-50/80 p-3 text-sm dark:border-gray-800 dark:bg-gray-900/60"
                    >
                      <p className="font-semibold text-gray-900 dark:text-gray-100">
                        Sec {s.label}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                        {s.cohort}
                      </p>
                      <dl className="mt-2 space-y-0.5 tabular-nums text-xs text-gray-700 dark:text-gray-300">
                        <div className="flex justify-between gap-2">
                          <dt>Roster</dt>
                          <dd>{s.roster_students}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt>Lectures</dt>
                          <dd>{s.finalized_lectures}</dd>
                        </div>
                        <div className="flex justify-between gap-2 text-green-700 dark:text-green-400">
                          <dt>Present</dt>
                          <dd>{s.total_present_marks}</dd>
                        </div>
                        <div className="flex justify-between gap-2 text-red-700 dark:text-red-400">
                          <dt>Absent</dt>
                          <dd>{s.total_absent_marks}</dd>
                        </div>
                      </dl>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div>
              <h2 className="mb-3 text-lg font-semibold text-gray-900 dark:text-gray-100">
                By subject
              </h2>
              {activeSubjectRows.length === 0 ? (
                <div className="card text-sm text-gray-500 dark:text-gray-400">
                  No face attendance in this date range. Widen dates or finalize a
                  session from Schedule.
                </div>
              ) : (
                <div className="space-y-4">
                  {activeSubjectRows.map((agg) => {
                    const rate = presentRatePercent(agg.present, agg.absent);
                    const low =
                      rate != null && rate < LOW_ATTENDANCE_THRESHOLD;
                    const activeSlots = agg.slots.filter((s) => s.lecture_count > 0);

                    return (
                      <div
                        key={agg.title}
                        className={clsx(
                          "card py-4 transition-shadow",
                          low &&
                            "ring-2 ring-orange-400/80 dark:ring-orange-500/60",
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                              {agg.title}
                            </h3>
                            {low && (
                              <span className="mt-1 inline-block rounded-md bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-900 dark:bg-orange-950/80 dark:text-orange-200">
                                Below {LOW_ATTENDANCE_THRESHOLD}% present
                              </span>
                            )}
                          </div>
                          {rate != null && (
                            <p className="text-sm tabular-nums text-gray-600 dark:text-gray-400">
                              <span className="font-semibold text-green-700 dark:text-green-400">
                                {rate.toFixed(1)}%
                              </span>{" "}
                              present
                            </p>
                          )}
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-3 text-center sm:max-w-md">
                          <div>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              Lectures
                            </p>
                            <p className="text-lg font-semibold tabular-nums">
                              {agg.lectureSessions}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              Present
                            </p>
                            <p className="text-lg font-semibold tabular-nums text-green-700 dark:text-green-400">
                              {agg.present}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              Absent
                            </p>
                            <p className="text-lg font-semibold tabular-nums text-red-700 dark:text-red-400">
                              {agg.absent}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3">
                          <AttendanceRatioBar
                            present={agg.present}
                            absent={agg.absent}
                          />
                        </div>

                        {activeSlots.length > 0 && (
                          <details className="mt-4 border-t border-gray-100 pt-3 dark:border-gray-800">
                            <summary className="cursor-pointer text-sm font-medium text-brand-700 hover:underline dark:text-brand-400">
                              Show class slots ({activeSlots.length})
                            </summary>
                            <div className="mt-4 space-y-6">
                              {groupBySection(activeSlots).map(
                                ([sectionId, slotRows]) => {
                                  const head = slotRows[0];
                                  return (
                                    <div key={`${agg.title}-${sectionId}`}>
                                      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                                        Section {head.section_label}
                                        {head.section_cohort
                                          ? ` · ${head.section_cohort}`
                                          : ""}
                                      </p>
                                      <div className="mt-2 space-y-4">
                                        {slotRows.map((slot) => (
                                          <div
                                            key={slot.scheduled_class_id}
                                            className="rounded-lg border border-gray-100 bg-gray-50/50 p-3 dark:border-gray-800 dark:bg-gray-900/40"
                                          >
                                            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                              {slot.slot_summary}
                                              {slot.room_code
                                                ? ` · Room ${slot.room_code}`
                                                : ""}
                                            </p>
                                            <div className="mt-2 overflow-x-auto">
                                              <table className="min-w-full text-xs">
                                                <thead>
                                                  <tr className="border-b text-left text-gray-500 dark:border-gray-700 dark:text-gray-400">
                                                    <th className="py-1.5 pr-3">
                                                      Date
                                                    </th>
                                                    <th className="py-1.5 pr-3 text-right">
                                                      P
                                                    </th>
                                                    <th className="py-1.5 pr-3 text-right">
                                                      A
                                                    </th>
                                                    <th className="py-1.5 text-right">
                                                      Tot
                                                    </th>
                                                  </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                                  {slot.lectures.map((lec) => (
                                                    <tr
                                                      key={lec.session_id}
                                                      className="text-gray-800 dark:text-gray-200"
                                                    >
                                                      <td className="py-1.5 pr-3 font-mono tabular-nums">
                                                        {lec.session_date}
                                                      </td>
                                                      <td className="py-1.5 pr-3 text-right tabular-nums text-green-700 dark:text-green-400">
                                                        {lec.present}
                                                      </td>
                                                      <td className="py-1.5 pr-3 text-right tabular-nums text-red-700 dark:text-red-400">
                                                        {lec.absent}
                                                      </td>
                                                      <td className="py-1.5 text-right tabular-nums text-gray-500">
                                                        {lec.total}
                                                      </td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                },
                              )}
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
        Reports
      </h1>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {role === "admin"
          ? "Institution-wide counters and manual attendance."
          : role === "student"
            ? "Open My attendance for your personal summary."
            : "Faculty reports appear when signed in as a teacher."}
      </p>

      <div className="card mt-8">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Attendance distribution
        </h2>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          All manual attendance records (present / late / absent).
        </p>
        <div className="mt-4 h-80 w-full min-h-[20rem]">
          {dashLoading || role !== "admin" ? (
            <div className="grid h-full place-items-center text-sm text-gray-500 dark:text-gray-400">
              {role === "admin" ? "Loading…" : "Admin only."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={100}
                  paddingAngle={2}
                  stroke="none"
                >
                  {pieData.map((_, idx) => (
                    <Cell key={idx} fill={ADMIN_PIE_COLORS[idx]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: number) => [v, ""]}
                  contentStyle={{ borderRadius: "8px", fontSize: "12px" }}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
