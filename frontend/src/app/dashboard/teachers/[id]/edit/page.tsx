"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Teacher } from "@/lib/types";

const DEPARTMENTS = [
  "Software Engineering",
  "Computer Science",
  "Information Technology",
  "Business Administration",
  "Artificial Intelligence",
  "Mathematics",
  "Physics",
];

const DESIGNATIONS: { value: Teacher["designation"]; label: string }[] = [
  { value: "lecturer", label: "Lecturer" },
  { value: "asst_prof", label: "Assistant Professor" },
  { value: "assoc_prof", label: "Associate Professor" },
  { value: "professor", label: "Professor" },
  { value: "hod", label: "Head of Department" },
];

type FormState = {
  first_name: string;
  last_name: string;
  phone: string;
  department: string;
  designation: Teacher["designation"];
  qualification: string;
  specialization: string;
  join_date: string;
  date_of_birth: string;
  address: string;
};

export default function EditTeacherPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);

  const { data: teacher, isLoading } = useQuery({
    queryKey: ["teacher", id],
    queryFn: async () => {
      const { data } = await api.get<Teacher>(`/teachers/${id}/`);
      return data;
    },
  });

  useEffect(() => {
    if (!teacher) return;
    setForm({
      first_name: teacher.user.first_name,
      last_name: teacher.user.last_name,
      phone: teacher.user.phone || "",
      department: teacher.department || DEPARTMENTS[0],
      designation: teacher.designation || "lecturer",
      qualification: teacher.qualification || "",
      specialization: teacher.specialization || "",
      join_date: teacher.join_date || "",
      date_of_birth: teacher.date_of_birth || "",
      address: teacher.address || "",
    });
  }, [teacher]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const payload: Partial<FormState> = { ...form };
      if (!payload.join_date) delete payload.join_date;
      if (!payload.date_of_birth) delete payload.date_of_birth;
      await api.patch(`/teachers/${id}/`, payload);
      toast.success("Teacher updated");
      router.push(`/dashboard/teachers/${id}`);
    } catch (err) {
      const res = (err as { response?: { status?: number; data?: Record<string, unknown> } })
        .response;
      if (res?.status === 401 || res?.status === 403) {
        toast.error("Not authorized.");
        return;
      }
      const msg =
        (res?.data && Object.values(res.data).flat().join(" ")) ||
        "Failed to update teacher.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  if (isLoading || !form || !teacher) {
    return <div className="text-sm text-gray-500">Loading…</div>;
  }

  return (
    <div>
      <Link
        href={`/dashboard/teachers/${id}`}
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to profile
      </Link>

      <h1 className="mt-4 text-2xl font-bold">Edit teacher</h1>
      <p className="text-sm text-gray-500">
        Employee ID and email are permanent and cannot be changed.
      </p>

      <div className="mt-4 inline-flex items-center gap-3 rounded-lg bg-gray-100 px-3 py-2 text-sm dark:bg-gray-900">
        <span className="font-mono font-semibold">{teacher.employee_id}</span>
        <span className="text-gray-400">·</span>
        <span className="text-gray-500">{teacher.user.email}</span>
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
            Professional
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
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
              <label className="label">Designation</label>
              <select
                className="input"
                value={form.designation}
                onChange={(e) =>
                  setForm({
                    ...form,
                    designation: e.target.value as Teacher["designation"],
                  })
                }
              >
                {DESIGNATIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Qualification</label>
              <input
                className="input"
                value={form.qualification}
                placeholder="e.g. PhD (CS), MS (SE)"
                onChange={(e) =>
                  setForm({ ...form, qualification: e.target.value })
                }
              />
            </div>
            <div>
              <label className="label">Specialization</label>
              <input
                className="input"
                value={form.specialization}
                placeholder="e.g. Machine Learning"
                onChange={(e) =>
                  setForm({ ...form, specialization: e.target.value })
                }
              />
            </div>
            <div>
              <label className="label">Join date</label>
              <input
                type="date"
                className="input"
                value={form.join_date}
                onChange={(e) =>
                  setForm({ ...form, join_date: e.target.value })
                }
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end gap-3 border-t pt-6">
          <Link href={`/dashboard/teachers/${id}`} className="btn-secondary">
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
