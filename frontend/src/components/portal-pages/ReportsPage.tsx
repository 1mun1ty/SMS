"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend,
} from "recharts";
import { clsx } from "clsx";
import { api } from "@/lib/api";
import type {
  DashboardStats,
  TeacherAttendanceAnalytics,
  TeacherSubjectSectionLecture,
  AdminAttendanceAnalytics,
} from "@/lib/types";
import { useAuthStore } from "@/store/auth";

// ── Constants ────────────────────────────────────────────────────────────────
const LOW_ATTENDANCE_THRESHOLD = 50;
const ADMIN_PIE_COLORS = ["#16a34a", "#f59e0b", "#dc2626"];

// ── Types ────────────────────────────────────────────────────────────────────
type SubjectAgg = {
  title: string;
  lectureSessions: number;
  present: number;
  absent: number;
  slots: TeacherSubjectSectionLecture[];
};

// ── Helpers ──────────────────────────────────────────────────────────────────
function buildSubjectAggregates(rows: TeacherSubjectSectionLecture[]): SubjectAgg[] {
  const m = new Map<string, SubjectAgg>();
  for (const row of rows) {
    const k = row.subject_title;
    if (!m.has(k)) m.set(k, { title: k, lectureSessions: 0, present: 0, absent: 0, slots: [] });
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
  for (const list of map.values()) list.sort((a, b) => a.slot_summary.localeCompare(b.slot_summary));
  return [...map.entries()].sort(([a], [b]) => a - b);
}

function presentRatePercent(present: number, absent: number): number | null {
  const t = present + absent;
  return t === 0 ? null : (present / t) * 100;
}

// ── Shared UI Components ─────────────────────────────────────────────────────
function AttendanceRatioBar({ present, absent, thin }: { present: number; absent: number; thin?: boolean }) {
  const total = present + absent;
  if (total === 0) return <div className={clsx("w-full rounded-full bg-gray-200 dark:bg-gray-700", thin ? "h-1.5" : "h-2.5")} />;
  const pct = (present / total) * 100;
  return (
    <div
      className={clsx("flex w-full overflow-hidden rounded-full bg-red-200 dark:bg-red-900/60", thin ? "h-1.5" : "h-2.5")}
      title={`${pct.toFixed(1)}% present · ${(100 - pct).toFixed(1)}% absent`}
    >
      <div className="h-full shrink-0 bg-emerald-500 transition-[width] dark:bg-emerald-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

function StatCard({
                    label,
                    value,
                    sub,
                    accent,
                  }: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: "green" | "red" | "amber" | "blue";
}) {
  const colors = {
    green: "text-emerald-600 dark:text-emerald-400",
    red: "text-red-600 dark:text-red-400",
    amber: "text-amber-600 dark:text-amber-400",
    blue: "text-blue-600 dark:text-blue-400",
  };
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500">{label}</p>
      <p className={clsx("mt-1.5 text-3xl font-bold tabular-nums", accent ? colors[accent] : "text-gray-900 dark:text-gray-100")}>
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{sub}</p>}
    </div>
  );
}

function RateBadge({ rate }: { rate: number | null }) {
  if (rate == null) return null;
  const low = rate < LOW_ATTENDANCE_THRESHOLD;
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
        low
          ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          : rate >= 75
            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
      )}
    >
      {low ? "⚠ " : rate >= 75 ? "✓ " : "~ "}
      {rate.toFixed(1)}%
    </span>
  );
}

// ── Admin Reports ─────────────────────────────────────────────────────────────
function AdminReports() {
  const [filterTeacherId, setFilterTeacherId] = useState("");
  const [filterCourseId, setFilterCourseId] = useState("");
  const [filterSectionId, setFilterSectionId] = useState("");

  const analyticsParams = useMemo(() => {
    const p = new URLSearchParams();
    if (filterTeacherId) p.set("teacher_id", filterTeacherId);
    if (filterCourseId) p.set("course_id", filterCourseId);
    if (filterSectionId) p.set("section_id", filterSectionId);
    const q = p.toString();
    return q ? `?${q}` : "";
  }, [filterTeacherId, filterCourseId, filterSectionId]);

  const { data: dash, isLoading: dashLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const { data } = await api.get<DashboardStats>("/reports/dashboard/");
      return data;
    },
  });

  const { data: adminReport, isLoading: adminLoading } = useQuery({
    queryKey: ["admin-attendance-analytics", analyticsParams],
    queryFn: async () => {
      const { data } = await api.get<AdminAttendanceAnalytics>(
        `/reports/admin/attendance/${analyticsParams}`,
      );
      return data;
    },
  });

  const subjectAggregates = useMemo(() => {
    if (!adminReport) return [];
    return buildSubjectAggregates(adminReport.subject_section_lectures);
  }, [adminReport]);

  const activeSubjectRows = useMemo(
    () => subjectAggregates.filter((a) => a.lectureSessions > 0 || a.present + a.absent > 0),
    [subjectAggregates],
  );

  const pieData = dash
    ? [
      { name: "Present", value: dash.attendance_breakdown.present },
      { name: "Late", value: dash.attendance_breakdown.late },
      { name: "Absent", value: dash.attendance_breakdown.absent },
    ]
    : [];

  // Bar chart data — top subjects by present rate
  const barData = activeSubjectRows
    .map((a) => ({
      name: a.title.length > 18 ? a.title.slice(0, 16) + "…" : a.title,
      fullName: a.title,
      present: a.present,
      absent: a.absent,
      rate: presentRatePercent(a.present, a.absent) ?? 0,
    }))
    .sort((a, b) => b.rate - a.rate);

  const totalPresent = activeSubjectRows.reduce((s, a) => s + a.present, 0);
  const totalAbsent = activeSubjectRows.reduce((s, a) => s + a.absent, 0);
  const overallRate = presentRatePercent(totalPresent, totalAbsent);

  const sectionOptions = useMemo(() => {
    if (!adminReport?.teaching_assignments || !filterCourseId) return [];
    const cid = Number(filterCourseId);
    const row = adminReport.teaching_assignments?.find((a: any) => a.course_id === cid);
    return row?.sections ?? [];
  }, [adminReport, filterCourseId]);

  const teacherOptions = useMemo(() => {
    if (!adminReport) return [];

    // normal API response
    if (Array.isArray((adminReport as any).teachers)) {
      return (adminReport as any).teachers;
    }

    // fallback from subject rows
    const map = new Map();

    (adminReport.subject_section_lectures ?? []).forEach((r: any) => {
      if (r.teacher_id && !map.has(r.teacher_id)) {
        map.set(r.teacher_id, {
          id: r.teacher_id,
          name:
            r.teacher_name ||
            r.teacher ||
            `Teacher ${r.teacher_id}`,
        });
      }
    });

    return [...map.values()];
  }, [adminReport]);

  const courseOptions = useMemo(() => {
    if (!adminReport) return [];

    // normal API response
    if (Array.isArray((adminReport as any).teaching_assignments)) {
      return (adminReport as any).teaching_assignments;
    }

    // fallback from subject rows
    const map = new Map();

    (adminReport.subject_section_lectures ?? []).forEach((r: any) => {
      const id =
        r.course_id ||
        r.subject_id;

      if (id && !map.has(id)) {
        map.set(id, {
          course_id: id,
          code:
            r.course_code ||
            r.subject_code ||
            "N/A",
          name:
            r.course_name ||
            r.subject_title ||
            "Unknown Course",
          sections: [],
        });
      }
    });

    return [...map.values()];
  }, [adminReport]);

  const hasFilters = filterTeacherId || filterCourseId || filterSectionId;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Reports</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Institution-wide attendance analytics across all teachers, courses, and sections.
          </p>
        </div>
      </div>

      {/* ── Filters ── */}
      <div className="mt-6 rounded-xl border border-gray-200 bg-white px-5 py-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="admin-teacher">Teacher</label>
            <select
              id="admin-teacher"
              className="input"
              value={filterTeacherId}
              onChange={(e) => { setFilterTeacherId(e.target.value); setFilterCourseId(""); setFilterSectionId(""); }}
            >
              <option value="">All teachers</option>
              {teacherOptions.map((t: any) => (
                <option key={t.id} value={String(t.id)}>{t.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="admin-course">Course</label>
            <select
              id="admin-course"
              className="input"
              value={filterCourseId}
              onChange={(e) => { setFilterCourseId(e.target.value); setFilterSectionId(""); }}
            >
              <option value="">All courses</option>
              {courseOptions.map((a: any) => (
                <option key={a.course_id} value={String(a.course_id)}>{a.code} — {a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="admin-section">Section</label>
            <select
              id="admin-section"
              className="input"
              disabled={!filterCourseId}
              value={filterSectionId}
              onChange={(e) => setFilterSectionId(e.target.value)}
            >
              <option value="">{filterCourseId ? "All sections" : "Pick course first"}</option>
              {sectionOptions.map((s: any) => (
                <option key={s.section_id} value={String(s.section_id)}>
                  Sec {s.label} ({s.roster_students})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            {hasFilters && (
              <button
                type="button"
                className="btn-secondary w-full"
                onClick={() => { setFilterTeacherId(""); setFilterCourseId(""); setFilterSectionId(""); }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      </div>

      {adminLoading || dashLoading ? (
        <div className="mt-8 grid h-40 place-items-center rounded-xl border border-gray-100 bg-white text-sm text-gray-400 dark:border-gray-800 dark:bg-gray-900">
          Loading…
        </div>
      ) : (
        <div className="mt-6 space-y-8">

          {/* ── Overview stat cards ── */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Overall present rate"
              value={overallRate != null ? `${overallRate.toFixed(1)}%` : "—"}
              sub={`${totalPresent} of ${totalPresent + totalAbsent} marks`}
              accent={overallRate == null ? undefined : overallRate >= 75 ? "green" : overallRate >= 50 ? "amber" : "red"}
            />
            <StatCard
              label="Total present marks"
              value={totalPresent.toLocaleString()}
              sub="Across all subjects"
              accent="green"
            />
            <StatCard
              label="Total absent marks"
              value={totalAbsent.toLocaleString()}
              sub="Across all subjects"
              accent="red"
            />
            <StatCard
              label="Subjects tracked"
              value={activeSubjectRows.length}
              sub="With at least one session"
              accent="blue"
            />
          </div>

          {/* ── Charts row ── */}
          {activeSubjectRows.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-5">
              {/* Bar chart – present rate by subject */}
              <div className="lg:col-span-3 rounded-xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                  Present rate by subject
                </h2>
                <p className="mt-0.5 text-xs text-gray-400">Sorted highest → lowest</p>
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barData} margin={{ top: 4, right: 8, left: -16, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" strokeOpacity={0.6} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={48} />
                      <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                      <Tooltip
                        formatter={(v: number, _n: string, props: any) => [`${v.toFixed(1)}%`, props.payload.fullName]}
                        contentStyle={{ borderRadius: "8px", fontSize: "12px" }}
                      />
                      <Bar dataKey="rate" radius={[4, 4, 0, 0]}>
                        {barData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={entry.rate >= 75 ? "#10b981" : entry.rate >= 50 ? "#f59e0b" : "#ef4444"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Pie chart – present vs absent overall */}
              <div className="lg:col-span-2 rounded-xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                  Overall distribution
                </h2>
                <p className="mt-0.5 text-xs text-gray-400">Manual records: present / late / absent</p>
                <div className="mt-4 h-64">
                  {pieData.every((d) => d.value === 0) ? (
                    <div className="grid h-full place-items-center text-xs text-gray-400">No manual records yet.</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="45%"
                          innerRadius={50}
                          outerRadius={85}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {pieData.map((_, idx) => (
                            <Cell key={idx} fill={ADMIN_PIE_COLORS[idx]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: number) => [v, ""]} contentStyle={{ borderRadius: "8px", fontSize: "12px" }} />
                        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: "12px" }} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── By subject cards ── */}
          <div>
            <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-gray-100">
              By subject
            </h2>
            {activeSubjectRows.length === 0 ? (
              <div className="rounded-xl border border-gray-100 bg-white p-6 text-sm text-gray-400 dark:border-gray-800 dark:bg-gray-900">
                No face attendance sessions recorded yet.
              </div>
            ) : (
              <div className="space-y-3">
                {activeSubjectRows.map((agg) => {
                  const rate = presentRatePercent(agg.present, agg.absent);
                  const low = rate != null && rate < LOW_ATTENDANCE_THRESHOLD;
                  const activeSlots = agg.slots.filter((s) => s.lecture_count > 0);

                  return (
                    <div
                      key={agg.title}
                      className={clsx(
                        "rounded-xl border bg-white shadow-sm transition-shadow dark:bg-gray-900",
                        low
                          ? "border-red-200 ring-1 ring-red-300/60 dark:border-red-900 dark:ring-red-800/60"
                          : "border-gray-100 dark:border-gray-800",
                      )}
                    >
                      {/* Card header */}
                      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Colored left indicator */}
                          <div
                            className={clsx(
                              "h-8 w-1 shrink-0 rounded-full",
                              rate == null ? "bg-gray-300" : rate >= 75 ? "bg-emerald-500" : rate >= 50 ? "bg-amber-400" : "bg-red-500",
                            )}
                          />
                          <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                            {agg.title}
                          </h3>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <RateBadge rate={rate} />
                          <span className="text-xs tabular-nums text-gray-400">
                            {agg.lectureSessions} lecture{agg.lectureSessions !== 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>

                      {/* Stats row */}
                      <div className="grid grid-cols-3 gap-px border-t border-gray-100 bg-gray-100 dark:border-gray-800 dark:bg-gray-800">
                        {[
                          { label: "Lectures", value: agg.lectureSessions, color: "" },
                          { label: "Present", value: agg.present, color: "text-emerald-600 dark:text-emerald-400" },
                          { label: "Absent", value: agg.absent, color: "text-red-600 dark:text-red-400" },
                        ].map(({ label, value, color }) => (
                          <div key={label} className="bg-white px-4 py-3 text-center dark:bg-gray-900">
                            <p className="text-xs text-gray-400">{label}</p>
                            <p className={clsx("text-xl font-bold tabular-nums", color || "text-gray-800 dark:text-gray-200")}>
                              {value}
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Ratio bar */}
                      <div className="px-5 py-3">
                        <AttendanceRatioBar present={agg.present} absent={agg.absent} />
                      </div>

                      {/* Expandable slots */}
                      {activeSlots.length > 0 && (
                        <details className="border-t border-gray-100 dark:border-gray-800">
                          <summary className="cursor-pointer px-5 py-2.5 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 select-none">
                            Show class slots ({activeSlots.length})
                          </summary>
                          <div className="px-5 pb-4 pt-3 space-y-5">
                            {groupBySection(activeSlots).map(([sectionId, slotRows]) => {
                              const head = slotRows[0];
                              return (
                                <div key={`${agg.title}-${sectionId}`}>
                                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                                    Section {head.section_label}
                                    {head.section_cohort ? ` · ${head.section_cohort}` : ""}
                                  </p>
                                  <div className="space-y-3">
                                    {slotRows.map((slot) => (
                                      <div
                                        key={slot.scheduled_class_id}
                                        className="rounded-lg border border-gray-100 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-gray-900/50"
                                      >
                                        <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
                                          {slot.slot_summary}
                                          {slot.room_code ? ` · Room ${slot.room_code}` : ""}
                                        </p>
                                        <div className="mt-2 overflow-x-auto">
                                          <table className="min-w-full text-xs">
                                            <thead>
                                            <tr className="border-b text-left text-gray-400 dark:border-gray-700">
                                              <th className="py-1.5 pr-3">Date</th>
                                              <th className="py-1.5 pr-3 text-right">P</th>
                                              <th className="py-1.5 pr-3 text-right">A</th>
                                              <th className="py-1.5 text-right">Tot</th>
                                            </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                            {slot.lectures.map((lec) => (
                                              <tr key={lec.session_id} className="text-gray-700 dark:text-gray-300">
                                                <td className="py-1.5 pr-3 font-mono tabular-nums">{lec.session_date}</td>
                                                <td className="py-1.5 pr-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{lec.present}</td>
                                                <td className="py-1.5 pr-3 text-right tabular-nums text-red-600 dark:text-red-400">{lec.absent}</td>
                                                <td className="py-1.5 text-right tabular-nums text-gray-400">{lec.total}</td>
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
                            })}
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

// ── Teacher Reports ───────────────────────────────────────────────────────────
function TeacherReports() {
  const [filterCourseId, setFilterCourseId] = useState("");
  const [filterSectionId, setFilterSectionId] = useState("");

  const analyticsParams = useMemo(() => {
    const p = new URLSearchParams();
    if (filterCourseId) p.set("course_id", filterCourseId);
    if (filterSectionId) p.set("section_id", filterSectionId);
    const q = p.toString();
    return q ? `?${q}` : "";
  }, [filterCourseId, filterSectionId]);

  const { data: teacherReport, isLoading: teacherLoading } = useQuery({
    queryKey: ["teacher-attendance-analytics", analyticsParams],
    queryFn: async () => {
      const { data } = await api.get<TeacherAttendanceAnalytics>(
        `/reports/teacher/attendance/${analyticsParams}`,
      );
      return data;
    },
  });

  const sectionOptions = useMemo(() => {
    if (!teacherReport?.teaching_assignments || !filterCourseId) return [];
    const cid = Number(filterCourseId);
    const row = teacherReport.teaching_assignments.find((a) => a.course_id === cid);
    return row?.sections ?? [];
  }, [teacherReport, filterCourseId]);

  const subjectAggregates = useMemo(() => {
    if (!teacherReport) return [];
    return buildSubjectAggregates(teacherReport.subject_section_lectures);
  }, [teacherReport]);

  const activeSubjectRows = useMemo(
    () => subjectAggregates.filter((a) => a.lectureSessions > 0 || a.present + a.absent > 0),
    [subjectAggregates],
  );

  const totalPresent = activeSubjectRows.reduce((s, a) => s + a.present, 0);
  const totalAbsent = activeSubjectRows.reduce((s, a) => s + a.absent, 0);
  const overallRate = presentRatePercent(totalPresent, totalAbsent);

  const barData = activeSubjectRows
    .map((a) => ({
      name: a.title.length > 18 ? a.title.slice(0, 16) + "…" : a.title,
      fullName: a.title,
      rate: presentRatePercent(a.present, a.absent) ?? 0,
    }))
    .sort((a, b) => b.rate - a.rate);

  const hasFilters = filterCourseId || filterSectionId;

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Reports</h1>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        <span className="font-medium text-gray-700 dark:text-gray-300">Your report only</span>{" "}
        — face numbers from your weekly slots. Changing filters reloads from the server.
      </p>

      {/* Filters */}
      <div className="mt-6 rounded-xl border border-gray-200 bg-white px-5 py-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="label" htmlFor="report-course">Course</label>
            <select
              id="report-course"
              className="input"
              value={filterCourseId}
              onChange={(e) => { setFilterCourseId(e.target.value); setFilterSectionId(""); }}
            >
              <option value="">All</option>
              {(teacherReport?.teaching_assignments ?? []).map((a) => (
                <option key={a.course_id} value={String(a.course_id)}>{a.code} — {a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="report-section">Section</label>
            <select
              id="report-section"
              className="input"
              disabled={!filterCourseId}
              value={filterSectionId}
              onChange={(e) => setFilterSectionId(e.target.value)}
            >
              <option value="">{filterCourseId ? "All sections" : "Pick course first"}</option>
              {sectionOptions.map((s) => (
                <option key={s.section_id} value={String(s.section_id)}>
                  Sec {s.label} ({s.roster_students}){s.from_admin_assignment ? " · Admin" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            {hasFilters && (
              <button type="button" className="btn-secondary w-full" onClick={() => { setFilterCourseId(""); setFilterSectionId(""); }}>
                Clear
              </button>
            )}
          </div>
        </div>
        {!teacherReport?.uses_portal_assignments && (
          <p className="mt-3 text-xs text-amber-800 dark:text-amber-200/90">
            No teaching assignments yet. Add under <strong>Admin → Courses &amp; sections</strong>.
          </p>
        )}
      </div>

      {teacherLoading || !teacherReport ? (
        <div className="mt-8 grid h-40 place-items-center rounded-xl border border-gray-100 bg-white text-sm text-gray-400 dark:border-gray-800 dark:bg-gray-900">
          Loading…
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {/* Overview stat cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Overall present rate"
              value={overallRate != null ? `${overallRate.toFixed(1)}%` : "—"}
              sub={`${totalPresent} of ${totalPresent + totalAbsent} marks`}
              accent={overallRate == null ? undefined : overallRate >= 75 ? "green" : overallRate >= 50 ? "amber" : "red"}
            />
            <StatCard label="Present marks" value={totalPresent} sub="All subjects" accent="green" />
            <StatCard label="Absent marks" value={totalAbsent} sub="All subjects" accent="red" />
            <StatCard label="Subjects" value={activeSubjectRows.length} sub="With sessions" accent="blue" />
          </div>

          {/* Bar chart */}
          {barData.length > 0 && (
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Present rate by subject</h2>
              <p className="mt-0.5 text-xs text-gray-400">Sorted highest → lowest</p>
              <div className="mt-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 4, right: 8, left: -16, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" strokeOpacity={0.6} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={48} />
                    <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      formatter={(v: number, _n: string, props: any) => [`${v.toFixed(1)}%`, props.payload.fullName]}
                      contentStyle={{ borderRadius: "8px", fontSize: "12px" }}
                    />
                    <Bar dataKey="rate" radius={[4, 4, 0, 0]}>
                      {barData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.rate >= 75 ? "#10b981" : entry.rate >= 50 ? "#f59e0b" : "#ef4444"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* By subject */}
          <div>
            <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-gray-100">By subject</h2>
            {activeSubjectRows.length === 0 ? (
              <div className="rounded-xl border border-gray-100 bg-white p-6 text-sm text-gray-400 dark:border-gray-800 dark:bg-gray-900">
                No face attendance yet. Finalize a session from Schedule.
              </div>
            ) : (
              <div className="space-y-3">
                {activeSubjectRows.map((agg) => {
                  const rate = presentRatePercent(agg.present, agg.absent);
                  const low = rate != null && rate < LOW_ATTENDANCE_THRESHOLD;
                  const activeSlots = agg.slots.filter((s) => s.lecture_count > 0);

                  return (
                    <div
                      key={agg.title}
                      className={clsx(
                        "rounded-xl border bg-white shadow-sm dark:bg-gray-900",
                        low ? "border-red-200 ring-1 ring-red-300/60 dark:border-red-900" : "border-gray-100 dark:border-gray-800",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={clsx("h-8 w-1 shrink-0 rounded-full", rate == null ? "bg-gray-300" : rate >= 75 ? "bg-emerald-500" : rate >= 50 ? "bg-amber-400" : "bg-red-500")} />
                          <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{agg.title}</h3>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <RateBadge rate={rate} />
                          <span className="text-xs tabular-nums text-gray-400">{agg.lectureSessions} lecture{agg.lectureSessions !== 1 ? "s" : ""}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-px border-t border-gray-100 bg-gray-100 dark:border-gray-800 dark:bg-gray-800">
                        {[
                          { label: "Lectures", value: agg.lectureSessions, color: "" },
                          { label: "Present", value: agg.present, color: "text-emerald-600 dark:text-emerald-400" },
                          { label: "Absent", value: agg.absent, color: "text-red-600 dark:text-red-400" },
                        ].map(({ label, value, color }) => (
                          <div key={label} className="bg-white px-4 py-3 text-center dark:bg-gray-900">
                            <p className="text-xs text-gray-400">{label}</p>
                            <p className={clsx("text-xl font-bold tabular-nums", color || "text-gray-800 dark:text-gray-200")}>{value}</p>
                          </div>
                        ))}
                      </div>

                      <div className="px-5 py-3">
                        <AttendanceRatioBar present={agg.present} absent={agg.absent} />
                      </div>

                      {activeSlots.length > 0 && (
                        <details className="border-t border-gray-100 dark:border-gray-800">
                          <summary className="cursor-pointer px-5 py-2.5 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 select-none">
                            Show class slots ({activeSlots.length})
                          </summary>
                          <div className="px-5 pb-4 pt-3 space-y-5">
                            {groupBySection(activeSlots).map(([sectionId, slotRows]) => {
                              const head = slotRows[0];
                              return (
                                <div key={`${agg.title}-${sectionId}`}>
                                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                                    Section {head.section_label}{head.section_cohort ? ` · ${head.section_cohort}` : ""}
                                  </p>
                                  <div className="space-y-3">
                                    {slotRows.map((slot) => (
                                      <div key={slot.scheduled_class_id} className="rounded-lg border border-gray-100 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-gray-900/50">
                                        <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
                                          {slot.slot_summary}{slot.room_code ? ` · Room ${slot.room_code}` : ""}
                                        </p>
                                        <div className="mt-2 overflow-x-auto">
                                          <table className="min-w-full text-xs">
                                            <thead>
                                            <tr className="border-b text-left text-gray-400 dark:border-gray-700">
                                              <th className="py-1.5 pr-3">Date</th>
                                              <th className="py-1.5 pr-3 text-right">P</th>
                                              <th className="py-1.5 pr-3 text-right">A</th>
                                              <th className="py-1.5 text-right">Tot</th>
                                            </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                            {slot.lectures.map((lec) => (
                                              <tr key={lec.session_id} className="text-gray-700 dark:text-gray-300">
                                                <td className="py-1.5 pr-3 font-mono tabular-nums">{lec.session_date}</td>
                                                <td className="py-1.5 pr-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{lec.present}</td>
                                                <td className="py-1.5 pr-3 text-right tabular-nums text-red-600 dark:text-red-400">{lec.absent}</td>
                                                <td className="py-1.5 text-right tabular-nums text-gray-400">{lec.total}</td>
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
                            })}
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

// ── Page root ─────────────────────────────────────────────────────────────────
export default function ReportsPage() {
  const role = useAuthStore((s) => s.user?.role);

  if (role === "teacher") return <TeacherReports />;
  if (role === "admin") return <AdminReports />;

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Reports</h1>
      <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
        {role === "student"
          ? "Open My Attendance for your personal summary."
          : "Sign in as a teacher or admin to view reports."}
      </p>
    </div>
  );
}
