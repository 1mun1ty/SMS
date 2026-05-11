"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  ACADEMIC_DEPARTMENTS,
  ACADEMIC_SEASONS,
  ACADEMIC_SEMESTERS,
  programsForDepartment,
} from "@/lib/academicOptions";
import { useCohortSections } from "@/lib/useCohortSections";
import type { Student } from "@/lib/types";

const DEFAULT_DEPT = ACADEMIC_DEPARTMENTS[0];

export default function AdminNewStudentPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    roll_number: "",
    program: programsForDepartment(DEFAULT_DEPT)[0] ?? "",
    department: DEFAULT_DEPT,
    batch_year: String(new Date().getFullYear()),
    season: "FA" as "FA" | "SP" | "SU",
    semester: "1",
    section_id_choice: "",
    address: "",
    date_of_birth: "",
    guardian_name: "",
    guardian_phone: "",
  });

  const programOptions = useMemo(
    () => programsForDepartment(form.department),
    [form.department],
  );

  useEffect(() => {
    if (programOptions.length === 0) return;
    if (programOptions.includes(form.program)) return;
    setForm((f) => ({
      ...f,
      program: programOptions[0] ?? f.program,
      section_id_choice: "",
    }));
  }, [programOptions, form.program]);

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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        program: form.program,
        department: form.department || "",
        batch_year: parseInt(form.batch_year, 10),
        season: form.season,
        semester: parseInt(form.semester, 10) || 1,
      };
      const phone = form.phone.trim();
      if (phone) payload.phone = phone;
      const roll = form.roll_number.trim();
      if (roll) payload.roll_number = roll;
      if (form.section_id_choice.trim()) {
        payload.section_id = parseInt(form.section_id_choice, 10);
      }
      const addr = form.address.trim();
      if (addr) payload.address = addr;
      const dob = form.date_of_birth.trim();
      if (dob) payload.date_of_birth = dob;
      const gn = form.guardian_name.trim();
      if (gn) payload.guardian_name = gn;
      const gp = form.guardian_phone.trim();
      if (gp) payload.guardian_phone = gp;

      const { data } = await api.post<Student>("/students/", payload);
      toast.success(`Student created: ${data.roll_number}`);
      router.push(`/admin/students/${data.id}`);
    } catch (err) {
      const body = (err as { response?: { data?: Record<string, unknown> } })
        .response?.data;
      const msg =
        (body && Object.values(body).flat().join(" ")) ||
        "Failed to create student.";
      toast.error(String(msg));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <Link
        href="/admin/students"
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        <ArrowLeft className="h-4 w-4" />
        Students
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Add student</h1>
      <p className="mt-1 text-sm text-gray-500">
        Roll number and email are generated automatically if you leave roll blank.
      </p>

      <form onSubmit={submit} className="mt-8 max-w-2xl space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="fn">
              First name
            </label>
            <input
              id="fn"
              className="input"
              required
              value={form.first_name}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="ln">
              Last name
            </label>
            <input
              id="ln"
              className="input"
              required
              value={form.last_name}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="phone">
              Phone
            </label>
            <input
              id="phone"
              className="input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="roll">
              Roll number (optional)
            </label>
            <input
              id="roll"
              className="input font-mono"
              placeholder="Auto-generate if empty"
              value={form.roll_number}
              onChange={(e) => setForm({ ...form, roll_number: e.target.value })}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="dept">
              Department
            </label>
            <select
              id="dept"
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
            <label className="label" htmlFor="prog">
              Program code
            </label>
            <select
              id="prog"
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
            <label className="label" htmlFor="year">
              Batch year
            </label>
            <input
              id="year"
              type="number"
              className="input"
              required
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
            <label className="label" htmlFor="season">
              Season
            </label>
            <select
              id="season"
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
            <label className="label" htmlFor="sem">
              Semester
            </label>
            <select
              id="sem"
              className="input"
              value={form.semester}
              onChange={(e) =>
                setForm({ ...form, semester: e.target.value, section_id_choice: "" })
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
          <label className="label" htmlFor="section_pick">
            Section
          </label>
          <select
            id="section_pick"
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
                : "Auto-assign section (recommended)"}
            </option>
            {cohortSections.map((s) => (
              <option key={s.id} value={String(s.id)}>
                Section {s.label} (max {s.max_students ?? 40} students)
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-500">
            Sections update when department, program, batch, season, or semester
            change. Leave on auto-assign to balance cohorts (max 40 per section).
          </p>
        </div>
        <div>
          <label className="label" htmlFor="addr">
            Address
          </label>
          <textarea
            id="addr"
            className="input min-h-[80px]"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>
        <div>
          <label className="label" htmlFor="dob">
            Date of birth
          </label>
          <input
            id="dob"
            type="date"
            className="input"
            value={form.date_of_birth}
            onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="gname">
              Guardian name
            </label>
            <input
              id="gname"
              className="input"
              value={form.guardian_name}
              onChange={(e) =>
                setForm({ ...form, guardian_name: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label" htmlFor="gphone">
              Guardian phone
            </label>
            <input
              id="gphone"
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
            Create student
          </button>
          <Link href="/admin/students" className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
