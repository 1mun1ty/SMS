"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Student } from "@/lib/types";

const PROGRAMS = ["BSE", "BSCS", "BSSE", "BSIT", "BBA", "BSAI"];
const DEPARTMENTS = [
  "Software Engineering",
  "Computer Science",
  "Information Technology",
  "Business Administration",
  "Artificial Intelligence",
];
const SEASONS: { value: "FA" | "SP" | "SU"; label: string }[] = [
  { value: "FA", label: "Fall" },
  { value: "SP", label: "Spring" },
  { value: "SU", label: "Summer" },
];

type FormState = {
  first_name: string;
  last_name: string;
  phone: string;
  department: string;
  program: string;
  batch_year: number;
  season: "FA" | "SP" | "SU";
  semester: number;
  address: string;
  date_of_birth: string;
  guardian_name: string;
  guardian_phone: string;
};

export default function EditStudentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);

  const { data: student, isLoading } = useQuery({
    queryKey: ["student", id],
    queryFn: async () => {
      const { data } = await api.get<Student>(`/students/${id}/`);
      return data;
    },
  });

  useEffect(() => {
    if (!student) return;
    setForm({
      first_name: student.user.first_name,
      last_name: student.user.last_name,
      phone: student.user.phone || "",
      department: student.department || DEPARTMENTS[0],
      program: student.program || PROGRAMS[0],
      batch_year: student.batch_year ?? new Date().getFullYear(),
      season: student.season || "FA",
      semester: student.semester ?? 1,
      address: student.address || "",
      date_of_birth: student.date_of_birth || "",
      guardian_name: student.guardian_name || "",
      guardian_phone: student.guardian_phone || "",
    });
  }, [student]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const payload = { ...form };
      if (!payload.date_of_birth) {
        // Django rejects an empty string for a date field.
        delete (payload as Partial<FormState>).date_of_birth;
      }
      await api.patch(`/students/${id}/`, payload);
      toast.success("Student updated");
      router.push(`/dashboard/students/${id}`);
    } catch (err) {
      const res = (err as { response?: { status?: number; data?: Record<string, unknown> } })
        .response;
      if (res?.status === 401 || res?.status === 403) {
        toast.error("Not authorized.");
        return;
      }
      const msg =
        (res?.data && Object.values(res.data).flat().join(" ")) ||
        "Failed to update student.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  if (isLoading || !form || !student) {
    return <div className="text-sm text-gray-500">Loading…</div>;
  }

  return (
    <div>
      <Link
        href={`/dashboard/students/${id}`}
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to profile
      </Link>

      <h1 className="mt-4 text-2xl font-bold">Edit student</h1>
      <p className="text-sm text-gray-500">
        Roll number and email are permanent and cannot be changed.
      </p>

      <div className="mt-4 inline-flex items-center gap-3 rounded-lg bg-gray-100 px-3 py-2 text-sm dark:bg-gray-900">
        <span className="font-mono font-semibold">{student.roll_number}</span>
        <span className="text-gray-400">·</span>
        <span className="text-gray-500">{student.user.email}</span>
      </div>

      <form onSubmit={submit} className="mt-6 card max-w-3xl space-y-6">
        <section>
          <h2 className="text-sm font-semibold uppercase text-gray-500">
            Personal
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="label">First name</label>
              <input
                className="input"
                value={form.first_name}
                onChange={(e) =>
                  setForm({ ...form, first_name: e.target.value })
                }
                required
              />
            </div>
            <div>
              <label className="label">Last name</label>
              <input
                className="input"
                value={form.last_name}
                onChange={(e) =>
                  setForm({ ...form, last_name: e.target.value })
                }
                required
              />
            </div>
            <div>
              <label className="label">Phone</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Date of birth</label>
              <input
                type="date"
                className="input"
                value={form.date_of_birth}
                onChange={(e) =>
                  setForm({ ...form, date_of_birth: e.target.value })
                }
              />
            </div>
            <div className="md:col-span-2">
              <label className="label">Address</label>
              <textarea
                className="input"
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold uppercase text-gray-500">
            Academic
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="label">Program</label>
              <select
                className="input"
                value={form.program}
                onChange={(e) => setForm({ ...form, program: e.target.value })}
              >
                {PROGRAMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Department</label>
              <select
                className="input"
                value={form.department}
                onChange={(e) =>
                  setForm({ ...form, department: e.target.value })
                }
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Season</label>
              <select
                className="input"
                value={form.season}
                onChange={(e) =>
                  setForm({
                    ...form,
                    season: e.target.value as "FA" | "SP" | "SU",
                  })
                }
              >
                {SEASONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Batch year</label>
              <input
                type="number"
                className="input"
                value={form.batch_year}
                min={2000}
                max={2100}
                onChange={(e) =>
                  setForm({ ...form, batch_year: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="label">Semester</label>
              <input
                type="number"
                className="input"
                value={form.semester}
                min={1}
                max={12}
                onChange={(e) =>
                  setForm({ ...form, semester: Number(e.target.value) })
                }
              />
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold uppercase text-gray-500">
            Guardian
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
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
        </section>

        <div className="flex justify-end gap-3 border-t pt-6">
          <Link href={`/dashboard/students/${id}`} className="btn-secondary">
            Cancel
          </Link>
          <button disabled={saving} className="btn-primary">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}
