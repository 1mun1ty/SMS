"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isAxiosError } from "axios";
import { Library, Plus, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Course, Section, Teacher, TeachingAssignmentRow } from "@/lib/types";
import { fetchAllPaginated } from "@/lib/scheduling";

function formatErr(err: unknown): string {
  if (isAxiosError(err) && err.response?.data) {
    const d = err.response.data as Record<string, unknown>;
    if (typeof d.detail === "string") return d.detail;
    if (Array.isArray(d.non_field_errors)) return String(d.non_field_errors[0]);
    if (typeof d.pairs === "object" && d.pairs !== null) {
      return JSON.stringify(d.pairs).slice(0, 400);
    }
    const parts: string[] = [];
    for (const [k, v] of Object.entries(d)) {
      if (Array.isArray(v)) parts.push(`${k}: ${v.join(", ")}`);
      else if (typeof v === "string") parts.push(`${k}: ${v}`);
    }
    if (parts.length) return parts.join(" · ");
  }
  return err instanceof Error ? err.message : "Request failed.";
}

type PairDraft = { key: string; courseId: number | ""; sectionId: number | "" };

function newPairRow(): PairDraft {
  return { key: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, courseId: "", sectionId: "" };
}

const SEMESTERS = [1, 2, 3] as const;
type SemesterNum = (typeof SEMESTERS)[number];

export default function AdminCoursesSectionsPage() {
  const qc = useQueryClient();
  const [teacherId, setTeacherId] = useState<number | "">("");
  const [semester, setSemester] = useState<SemesterNum | "">("");
  const [pairRows, setPairRows] = useState<PairDraft[]>(() => [newPairRow()]);

  const { data: assignments = [], isLoading: rowsLoading } = useQuery({
    queryKey: ["admin-teaching-assignments"],
    queryFn: async () => {
      const { data } = await api.get<TeachingAssignmentRow[]>(
        "/teachers/teaching-assignments/",
      );
      return Array.isArray(data) ? data : [];
    },
  });

  const { data: teachers = [], isLoading: teachersLoading } = useQuery({
    queryKey: ["admin-teaching-assignments-teachers"],
    queryFn: () => fetchAllPaginated<Teacher>("/teachers/"),
  });

  // Fetch ALL courses once; filter client-side by semester
  const { data: allCourses = [], isLoading: coursesLoading } = useQuery({
    queryKey: ["admin-teaching-assignments-courses"],
    queryFn: () => fetchAllPaginated<Course>("/students/courses/"),
  });

  // Fetch ALL sections once; filter client-side by semester
  const { data: allSections = [], isLoading: sectionsLoading } = useQuery({
    queryKey: ["admin-teaching-assignments-sections"],
    queryFn: () => fetchAllPaginated<Section>("/scheduling/sections/"),
  });

  // Courses filtered to selected semester
  const filteredCourses = useMemo(() => {
    if (semester === "") return allCourses;
    return allCourses.filter((c) => c.semester === semester);
  }, [allCourses, semester]);

  // Sections filtered to selected semester (Section.semester is the semester number of the cohort)
  const filteredSections = useMemo(() => {
    if (semester === "") return allSections;
    return [...allSections]
      .filter((s) => s.semester === semester)
      .sort((a, b) => {
        const ca = `${a.department}|${a.program}|${a.batch_year}|${a.label}`;
        const cb = `${b.department}|${b.program}|${b.batch_year}|${b.label}`;
        return ca.localeCompare(cb);
      });
  }, [allSections, semester]);

  const sortedSectionsAll = useMemo(
    () =>
      [...allSections].sort((a, b) => {
        const ca = `${a.department}|${a.program}|${a.batch_year}|${a.label}`;
        const cb = `${b.department}|${b.program}|${b.batch_year}|${b.label}`;
        return ca.localeCompare(cb);
      }),
    [allSections],
  );

  const displayedSections = semester !== "" ? filteredSections : sortedSectionsAll;

  const addPairRow = useCallback(() => {
    setPairRows((prev) => [...prev, newPairRow()]);
  }, []);

  const removePairRow = useCallback((key: string) => {
    setPairRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((r) => r.key !== key);
    });
  }, []);

  const updatePair = useCallback((key: string, patch: Partial<PairDraft>) => {
    setPairRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );
  }, []);

  const bulkMut = useMutation({
    mutationFn: async () => {
      if (teacherId === "") throw new Error("Select a teacher.");
      const pairs = pairRows
        .filter((r) => r.courseId !== "" && r.sectionId !== "")
        .map((r) => ({ course: r.courseId, section: r.sectionId }));
      if (pairs.length === 0) {
        throw new Error("Add at least one course and section row (fill both dropdowns).");
      }
      const { data } = await api.post<{
        created_count: number;
        skipped_existing: number;
      }>("/teachers/teaching-assignments/bulk/", {
        teacher: teacherId,
        pairs,
      });
      return data;
    },
    onSuccess: async (data) => {
      const { created_count, skipped_existing } = data;
      if (created_count > 0) {
        toast.success(
          `Saved ${created_count} new assignment${created_count === 1 ? "" : "s"}.` +
            (skipped_existing > 0
              ? ` ${skipped_existing} row${skipped_existing === 1 ? " was" : "s were"} already linked (skipped).`
              : "") +
            " The teacher gets one notification listing the new courses.",
        );
      } else {
        toast.message(
          `No new rows — all ${skipped_existing} pair${skipped_existing === 1 ? "" : "s"} already exist for this teacher.`,
        );
      }
      setPairRows([newPairRow()]);
      await qc.invalidateQueries({ queryKey: ["admin-teaching-assignments"] });
    },
    onError: (e) => toast.error(formatErr(e)),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/teachers/teaching-assignments/${id}/`);
    },
    onSuccess: async () => {
      toast.success("Assignment removed.");
      await qc.invalidateQueries({ queryKey: ["admin-teaching-assignments"] });
    },
    onError: (e) => toast.error(formatErr(e)),
  });

  const busy =
    teachersLoading ||
    coursesLoading ||
    sectionsLoading ||
    rowsLoading;

  return (
    <div>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600/15 text-brand-700 dark:text-brand-300">
          <Library className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Courses &amp; sections
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
            Pick a teacher and semester, then add course and section rows — save once to
            assign them all. Teachers see only these pairings when scheduling.
            Catalog:{" "}
            <span className="tabular-nums text-gray-700 dark:text-gray-300">
              {allCourses.length}
            </span>{" "}
            courses ·{" "}
            <span className="tabular-nums text-gray-700 dark:text-gray-300">
              {allSections.length}
            </span>{" "}
            sections in the system.
          </p>
        </div>
      </div>

      <section className="mt-8 card max-w-3xl space-y-4">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
          New assignments (bulk)
        </h2>

        {/* Teacher */}
        <div>
          <label className="label" htmlFor="ta-teacher">
            Teacher
          </label>
          <select
            id="ta-teacher"
            className="input max-w-xl"
            disabled={busy}
            value={teacherId === "" ? "" : teacherId}
            onChange={(e) => {
              setTeacherId(e.target.value ? Number(e.target.value) : "");
              setPairRows([newPairRow()]);
            }}
          >
            <option value="">
              {teachersLoading ? "Loading…" : "Select teacher"}
            </option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.employee_id} — {t.user.first_name} {t.user.last_name}
              </option>
            ))}
          </select>
        </div>

        {/* Semester picker */}
        <div>
          <label className="label" htmlFor="ta-semester">
            Semester
          </label>
          <select
            id="ta-semester"
            className="input max-w-xs"
            disabled={busy || teacherId === ""}
            value={semester === "" ? "" : semester}
            onChange={(e) => {
              const val = e.target.value ? (Number(e.target.value) as SemesterNum) : "";
              setSemester(val);
              // Reset pair rows when semester changes
              setPairRows([newPairRow()]);
            }}
          >
            <option value="">Select semester</option>
            {SEMESTERS.map((s) => (
              <option key={s} value={s}>
                Semester {s}
              </option>
            ))}
          </select>
          {semester !== "" && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Showing{" "}
              <span className="font-medium text-gray-700 dark:text-gray-300">
                {filteredCourses.length}
              </span>{" "}
              courses and{" "}
              <span className="font-medium text-gray-700 dark:text-gray-300">
                {filteredSections.length}
              </span>{" "}
              sections for Semester {semester}.
            </p>
          )}
        </div>

        {/* Course + section pair rows */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Course &amp; section rows
            </p>
            <button
              type="button"
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              disabled={busy || teacherId === "" || semester === ""}
              onClick={addPairRow}
            >
              <Plus className="h-3.5 w-3.5" />
              Add another course &amp; section
            </button>
          </div>

          {semester === "" && teacherId !== "" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-400">
              Select a semester above to filter the course and section dropdowns.
            </p>
          )}

          {(semester !== "" || teacherId === "") &&
            pairRows.map((row, idx) => (
              <div
                key={row.key}
                className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-3 sm:flex-row sm:items-end dark:border-gray-800 dark:bg-gray-950"
              >
                <div className="grid flex-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor={`ta-course-${row.key}`}>
                      Course {idx + 1}
                    </label>
                    <select
                      id={`ta-course-${row.key}`}
                      className="input"
                      disabled={busy || teacherId === "" || semester === ""}
                      value={row.courseId === "" ? "" : row.courseId}
                      onChange={(e) =>
                        updatePair(row.key, {
                          courseId: e.target.value ? Number(e.target.value) : "",
                        })
                      }
                    >
                      <option value="">
                        {coursesLoading ? "Loading…" : "Select course"}
                      </option>
                      {filteredCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`ta-section-${row.key}`}>
                      Section {idx + 1}
                    </label>
                    <select
                      id={`ta-section-${row.key}`}
                      className="input"
                      disabled={busy || teacherId === "" || semester === ""}
                      value={row.sectionId === "" ? "" : row.sectionId}
                      onChange={(e) =>
                        updatePair(row.key, {
                          sectionId: e.target.value ? Number(e.target.value) : "",
                        })
                      }
                    >
                      <option value="">
                        {sectionsLoading ? "Loading…" : "Select section"}
                      </option>
                      {displayedSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          Sec {s.label} · {s.department} / {s.program} · {s.batch_year}{" "}
                          {s.season} S{s.semester}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-gray-200 px-2 py-2 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-900"
                  disabled={busy || pairRows.length <= 1}
                  title={pairRows.length <= 1 ? "Keep at least one row" : "Remove this row"}
                  onClick={() => removePairRow(row.key)}
                >
                  <X className="h-4 w-4" />
                  <span className="sm:hidden">Remove row</span>
                </button>
              </div>
            ))}
        </div>

        <button
          type="button"
          className="btn-primary"
          disabled={busy || bulkMut.isPending || teacherId === "" || semester === ""}
          onClick={() => bulkMut.mutate()}
        >
          {bulkMut.isPending ? "Saving…" : "Save all assignments"}
        </button>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Duplicate course+section lines in this form are merged. Rows already in the database
          for this teacher are skipped without error.
        </p>
      </section>

      <section className="mt-8 card overflow-hidden p-0">
        <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Current assignments
          </h2>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {assignments.length} row{assignments.length === 1 ? "" : "s"}
          </p>
        </div>
        {rowsLoading ? (
          <p className="p-6 text-sm text-gray-500">Loading…</p>
        ) : assignments.length === 0 ? (
          <p className="p-6 text-sm text-gray-500">
            No assignments yet. Add at least one so teachers see restricted course/section
            lists when scheduling.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-semibold uppercase text-gray-500">
                    Teacher
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-semibold uppercase text-gray-500">
                    Course
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-semibold uppercase text-gray-500">
                    Section
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-semibold uppercase text-gray-500">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-800 dark:bg-gray-950">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2">
                      <div className="font-medium text-gray-900 dark:text-gray-100">
                        {a.teacher.employee_id}
                      </div>
                      <div className="text-xs text-gray-500">
                        {a.teacher.user.first_name} {a.teacher.user.last_name}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <span className="font-mono text-xs">{a.course.code}</span>
                      <div className="text-gray-600 dark:text-gray-400">
                        {a.course.name}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      Sec {a.section.label}
                      <div className="text-xs text-gray-500">
                        {a.section.department} / {a.section.program} · batch{" "}
                        {a.section.batch_year}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                        disabled={deleteMut.isPending}
                        onClick={() => {
                          if (
                            confirm(
                              "Remove this assignment? If this was their last row, scheduling returns to the full course list until you add assignments again.",
                            )
                          ) {
                            deleteMut.mutate(a.id);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
