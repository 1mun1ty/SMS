"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Teacher } from "@/lib/types";

const DEPARTMENTS = [
  "Computer Science",
  "Software Engineering",
  "Information Technology",
  "Business Administration",
  "Artificial Intelligence",
];

const DESIGNATIONS: {
  value: Teacher["designation"];
  label: string;
}[] = [
  { value: "lecturer", label: "Lecturer" },
  { value: "asst_prof", label: "Assistant Professor" },
  { value: "assoc_prof", label: "Associate Professor" },
  { value: "professor", label: "Professor" },
  { value: "hod", label: "Head of Department" },
];

export default function AdminNewTeacherPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    employee_id: "",
    department: "Computer Science",
    designation: "lecturer" as Teacher["designation"],
    qualification: "",
    specialization: "",
    join_date: "",
    address: "",
    date_of_birth: "",
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        department: form.department,
        designation: form.designation,
      };
      const phone = form.phone.trim();
      if (phone) payload.phone = phone;
      const eid = form.employee_id.trim();
      if (eid) payload.employee_id = eid;
      const q = form.qualification.trim();
      if (q) payload.qualification = q;
      const s = form.specialization.trim();
      if (s) payload.specialization = s;
      const jd = form.join_date.trim();
      if (jd) payload.join_date = jd;
      const addr = form.address.trim();
      if (addr) payload.address = addr;
      const dob = form.date_of_birth.trim();
      if (dob) payload.date_of_birth = dob;

      const { data } = await api.post<Teacher>("/teachers/", payload);
      toast.success(`Teacher created: ${data.employee_id}`);
      router.push(`/admin/teachers/${data.id}`);
    } catch (err) {
      const body = (err as { response?: { data?: Record<string, unknown> } })
        .response?.data;
      const msg =
        (body && Object.values(body).flat().join(" ")) ||
        "Failed to create teacher.";
      toast.error(String(msg));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <Link
        href="/admin/teachers"
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        <ArrowLeft className="h-4 w-4" />
        Teachers
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Add teacher</h1>
      <p className="mt-1 text-sm text-gray-500">
        Employee ID and email are generated if you leave ID blank.
      </p>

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
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Phone</label>
            <input
              className="input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Employee ID (optional)</label>
            <input
              className="input font-mono"
              placeholder="Auto-generate if empty"
              value={form.employee_id}
              onChange={(e) =>
                setForm({ ...form, employee_id: e.target.value })
              }
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Department</label>
            <select
              className="input"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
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
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Qualification</label>
            <input
              className="input"
              value={form.qualification}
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
              onChange={(e) =>
                setForm({ ...form, specialization: e.target.value })
              }
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Join date</label>
            <input
              type="date"
              className="input"
              value={form.join_date}
              onChange={(e) => setForm({ ...form, join_date: e.target.value })}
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
        </div>
        <div>
          <label className="label">Address</label>
          <textarea
            className="input min-h-[80px]"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>

        <div className="flex gap-3 pt-4">
          <button type="submit" disabled={loading} className="btn-primary">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create teacher
          </button>
          <Link href="/admin/teachers" className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
