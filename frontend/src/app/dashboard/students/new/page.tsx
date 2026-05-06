"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, Loader2 } from "lucide-react";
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

export default function NewStudentPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<Student | null>(null);
  const [copied, setCopied] = useState(false);

  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    program: "BSE",
    department: "Software Engineering",
    batch_year: new Date().getFullYear(),
    season: "FA" as "FA" | "SP" | "SU",
    semester: 1,
    address: "",
    guardian_name: "",
    guardian_phone: "",
  });

  const rollPreview = `${form.season}${String(form.batch_year).slice(-2)}-${form.program}-XXX`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post<Student>("/students/", form);
      setCreated(data);
      toast.success(`Student created: ${data.roll_number}`);
    } catch (err) {
      const res = (err as { response?: { status?: number; data?: Record<string, unknown> } })
        .response;
      if (res?.status === 401 || res?.status === 403) {
        toast.error("Your session is not authorized. Please sign in again.");
        setTimeout(() => router.push("/login"), 1200);
        return;
      }
      const body = res?.data;
      const msg =
        (body && Object.values(body).flat().join(" ")) ||
        "Failed to create student.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function copyRoll() {
    if (!created) return;
    await navigator.clipboard.writeText(created.roll_number);
    setCopied(true);
    toast.success("Roll number copied");
    setTimeout(() => setCopied(false), 2000);
  }

  if (created) {
    return (
      <div>
        <Link
          href="/dashboard/students"
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to students
        </Link>

        <div className="mt-8 card max-w-2xl mx-auto text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
            <Check className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-2xl font-bold">Student created</h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">
            Share this roll number with <b>{created.user.first_name} {created.user.last_name}</b>.
            They will use it at <b>/register-face</b> to enroll their face.
          </p>

          <div className="mt-6 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50 p-6 dark:border-brand-800 dark:bg-brand-950">
            <div className="text-xs uppercase text-brand-700 dark:text-brand-300">
              Roll Number
            </div>
            <div className="mt-2 font-mono text-3xl font-bold tracking-wider text-brand-700 dark:text-brand-200">
              {created.roll_number}
            </div>
            <button onClick={copyRoll} className="btn-secondary mt-4">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          <div className="mt-8 flex justify-center gap-3">
            <button
              onClick={() => {
                setCreated(null);
                setForm((f) => ({
                  ...f,
                  first_name: "",
                  last_name: "",
                  phone: "",
                  address: "",
                  guardian_name: "",
                  guardian_phone: "",
                }));
              }}
              className="btn-secondary"
            >
              Add another
            </button>
            <button
              onClick={() => router.push("/dashboard/students")}
              className="btn-primary"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Link
        href="/dashboard/students"
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to students
      </Link>

      <h1 className="mt-4 text-2xl font-bold">Add Student</h1>
      <p className="text-sm text-gray-500">
        The roll number is generated automatically from the season, batch year,
        and program.
      </p>

      <div className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm dark:bg-brand-950">
        <span className="text-gray-500">Next roll number will be:</span>
        <span className="font-mono font-semibold text-brand-700 dark:text-brand-200">
          {rollPreview}
        </span>
      </div>

      <form onSubmit={submit} className="mt-6 card space-y-6 max-w-3xl">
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
            <div className="md:col-span-2">
              <label className="label">Phone</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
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
                required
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
            Guardian (optional)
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
          <Link href="/dashboard/students" className="btn-secondary">
            Cancel
          </Link>
          <button disabled={loading} className="btn-primary">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Student
          </button>
        </div>
      </form>
    </div>
  );
}
