"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  ACADEMIC_DEPARTMENTS,
  ACADEMIC_PROGRAMS,
  ACADEMIC_SEASONS,
  ACADEMIC_SEMESTERS,
  programsForDepartment,
} from "@/lib/academicOptions";
import { useCohortSections } from "@/lib/useCohortSections";
import type { Student } from "@/lib/types";

export default function AdminEditStudentPage() {
  const params = useParams();
  const id = Number(params.id);
  const router = useRouter();
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);

  const { data: student, isLoading } = useQuery({
    queryKey: ["admin-student", id],
    queryFn: async () => {
      const { data } = await api.get<Student>(`/students/${id}/`);
      return data;
    },
    enabled: Number.isFinite(id),
  });

  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    program: ACADEMIC_PROGRAMS[0],
    department: "",
    batch_year: "",
    season: "FA" as "FA" | "SP" | "SU",
    semester: "1",
    section_id_choice: "",
    address: "",
    date_of_birth: "",
    guardian_name: "",
    guardian_phone: "",
  });

  useEffect(() => {
    if (!student) return;
    setForm({
      first_name: student.user.first_name,
      last_name: student.user.last_name,
      phone: student.user.phone || "",
      program: student.program || ACADEMIC_PROGRAMS[0],
      department: student.department || ACADEMIC_DEPARTMENTS[0],
      batch_year: student.batch_year ? String(student.batch_year) : "",
      season: student.season,
      semester: student.semester ? String(student.semester) : "1",
      section_id_choice: student.section ? String(student.section.id) : "",
      address: student.address || "",
      date_of_birth: student.date_of_birth || "",
      guardian_name: student.guardian_name || "",
      guardian_phone: student.guardian_phone || "",
    });
  }, [student]);

  const batchNum = useMemo(() => {
    const n = parseInt(form.batch_year, 10);
    return Number.isFinite(n) ? n : ("" as const);
  }, [form.batch_year]);
  const semNum = useMemo(() => {
    const n = parseInt(form.semester, 10);
    return Number.isFinite(n) ? n : ("" as const);
  }, [form.semester]);

  const { data: cohortSections = [], isFetching: sectionsLoading } =
    useCohortSections({
      department: form.department,
      program: form.program,
      batchYear: batchNum,
      season: form.season,
      semester: semNum,
    });

  const programOptions = useMemo(
    () =>
      programsForDepartment(form.department, undefined, [
        form.program,
      ]),
    [form.department, form.program],
  );

  const sectionSelectOptions = useMemo(() => {
    const map = new Map(cohortSections.map((s) => [s.id, s]));
    if (student?.section && !map.has(student.section.id)) {
      map.set(student.section.id, student.section);
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [cohortSections, student?.section]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone.trim(),
        program: form.program,
        department: form.department || "",
        batch_year: form.batch_year ? parseInt(form.batch_year, 10) : null,
        season: form.season,
        semester: parseInt(form.semester, 10) || 1,
        address: form.address.trim(),
        guardian_name: form.guardian_name.trim(),
        guardian_phone: form.guardian_phone.trim(),
      };
      payload.section_id = form.section_id_choice.trim()
        ? parseInt(form.section_id_choice, 10)
        : null;
      if (form.date_of_birth.trim()) {
        payload.date_of_birth = form.date_of_birth.trim();
      } else {
        payload.date_of_birth = null;
      }

      await api.patch(`/students/${id}/`, payload);
      toast.success("Student updated.");
      qc.invalidateQueries({ queryKey: ["admin-student", id] });
      qc.invalidateQueries({ queryKey: ["admin-students"] });
      router.push(`/admin/students/${id}`);
    } catch (err) {
      const body = (err as { response?: { data?: Record<string, unknown> } })
        .response?.data;
      const msg =
        (body && Object.values(body).flat().join(" ")) || "Update failed.";
      toast.error(String(msg));
    } finally {
      setLoading(false);
    }
  }

  if (!Number.isFinite(id)) {
    return <p className="text-sm text-gray-500">Invalid student.</p>;
  }

  if (isLoading || !student) {
    return <p className="text-sm text-gray-500">Loading…</p>;
  }

  return (
    <div>
      <Link
        href={`/admin/students/${id}`}
        className="text-sm text-gray-500 hover:underline"
      >
        ← {student.roll_number}
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Edit student</h1>
      <p className="mt-1 font-mono text-sm text-gray-500">{student.roll_number}</p>

      <form onSubmit={submit} className="mt-8 max-w-2xl space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">First name</label>
            <input
              className="input"
              required
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Last name</label>
            <input
              className="input"
              required
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="label">Phone</label>
          <input
            className="input"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Department</label>
            <select
              className="input"
              value={form.department}
              onChange={(e) => {
                const department = e.target.value;
                const opts = programsForDepartment(department);
                const program = opts.includes(form.program)
                  ? form.program
                  : opts[0] ?? form.program;
                setForm({
                  ...form,
                  department,
                  program,
                  section_id_choice: "",
                });
              }}
            >
              {ACADEMIC_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Program code</label>
            <select
              className="input"
              value={form.program}
              onChange={(e) =>
                setForm({
                  ...form,
                  program: e.target.value,
                  section_id_choice: "",
                })
              }
            >
              {programOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label">Batch year</label>
            <input
              type="number"
              className="input"
              min={2000}
              max={2100}
              value={form.batch_year}
              onChange={(e) =>
                setForm({
                  ...form,
                  batch_year: e.target.value,
                  section_id_choice: "",
                })
              }
            />
          </div>
          <div>
            <label className="label">Season</label>
            <select
              className="input"
              value={form.season}
              onChange={(e) =>
                setForm({
                  ...form,
                  season: e.target.value as typeof form.season,
                  section_id_choice: "",
                })
              }
            >
              {ACADEMIC_SEASONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Semester</label>
            <select
              className="input"
              value={form.semester}
              onChange={(e) =>
                setForm({
                  ...form,
                  semester: e.target.value,
                  section_id_choice: "",
                })
              }
            >
              {ACADEMIC_SEMESTERS.map((n) => (
                <option key={n} value={String(n)}>
                  Semester {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Section</label>
          <select
            className="input"
            value={form.section_id_choice}
            onChange={(e) =>
              setForm({ ...form, section_id_choice: e.target.value })
            }
            disabled={batchNum === ""}
          >
            <option value="">
              {sectionsLoading
                ? "Loading sections…"
                : "Auto-assign / rebalance sections"}
            </option>
            {sectionSelectOptions.map((s) => (
              <option key={s.id} value={String(s.id)}>
                Section {s.label} (max {s.max_students ?? 40})
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-500">
            Pick a section for this cohort or use auto-assign. Saving always
            refreshes placement when cohort fields change.
          </p>
        </div>

        <div>
          <label className="label">Address</label>
          <textarea
            className="input min-h-[80px]"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>
        <div>
          <label className="label">Date of birth</label>
          <input
            type="date"
            className="input"
            value={form.date_of_birth}
            onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Guardian name</label>
            <input
              className="input"
              value={form.guardian_name}
              onChange={(e) =>
                setForm({ ...form, guardian_name: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Guardian phone</label>
            <input
              className="input"
              value={form.guardian_phone}
              onChange={(e) =>
                setForm({ ...form, guardian_phone: e.target.value })
              }
            />
          </div>
        </div>

        <div className="flex gap-3 pt-4">
          <button type="submit" disabled={loading} className="btn-primary">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </button>
          <Link href={`/admin/students/${id}`} className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
