"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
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

export default function AdminEditTeacherPage() {
  const params = useParams();
  const id = Number(params.id);
  const router = useRouter();
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);

  const { data: teacher, isLoading } = useQuery({
    queryKey: ["admin-teacher", id],
    queryFn: async () => {
      const { data } = await api.get<Teacher>(`/teachers/${id}/`);
      return data;
    },
    enabled: Number.isFinite(id),
  });

  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    department: "",
    designation: "lecturer" as Teacher["designation"],
    qualification: "",
    specialization: "",
    join_date: "",
    address: "",
    date_of_birth: "",
  });

  useEffect(() => {
    if (!teacher) return;
    setForm({
      first_name: teacher.user.first_name,
      last_name: teacher.user.last_name,
      phone: teacher.user.phone || "",
      department: teacher.department || DEPARTMENTS[0],
      designation: teacher.designation,
      qualification: teacher.qualification || "",
      specialization: teacher.specialization || "",
      join_date: teacher.join_date || "",
      address: teacher.address || "",
      date_of_birth: teacher.date_of_birth || "",
    });
  }, [teacher]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone.trim(),
        department: form.department,
        designation: form.designation,
        qualification: form.qualification.trim(),
        specialization: form.specialization.trim(),
        address: form.address.trim(),
      };
      payload.join_date = form.join_date.trim() || null;
      payload.date_of_birth = form.date_of_birth.trim() || null;

      await api.patch(`/teachers/${id}/`, payload);
      toast.success("Teacher updated.");
      qc.invalidateQueries({ queryKey: ["admin-teacher", id] });
      qc.invalidateQueries({ queryKey: ["admin-teachers"] });
      router.push(`/admin/teachers/${id}`);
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
    return <p className="text-sm text-gray-500">Invalid teacher.</p>;
  }

  if (isLoading || !teacher) {
    return <p className="text-sm text-gray-500">Loading…</p>;
  }

  return (
    <div>
      <Link
        href={`/admin/teachers/${id}`}
        className="text-sm text-gray-500 hover:underline"
      >
        ← {teacher.employee_id}
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Edit teacher</h1>
      <p className="mt-1 font-mono text-sm text-gray-500">{teacher.employee_id}</p>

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
            Save
          </button>
          <Link href={`/admin/teachers/${id}`} className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
