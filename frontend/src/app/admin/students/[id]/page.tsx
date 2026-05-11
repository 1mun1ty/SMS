"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Student } from "@/lib/types";
import { formatStudentSectionLine } from "@/lib/useCohortSections";
import { ConfirmDialog } from "@/components/ConfirmDialog";

export default function AdminStudentDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const router = useRouter();
  const qc = useQueryClient();
  const [delOpen, setDelOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const { data: student, isLoading } = useQuery({
    queryKey: ["admin-student", id],
    queryFn: async () => {
      const { data } = await api.get<Student>(`/students/${id}/`);
      return data;
    },
    enabled: Number.isFinite(id),
  });

  async function remove() {
    await api.delete(`/students/${id}/`);
    toast.success("Student removed.");
    qc.invalidateQueries({ queryKey: ["admin-students"] });
    router.push("/admin/students");
  }

  async function resetFace() {
    await api.post(`/students/${id}/reset_face/`);
    toast.success("Face enrollment cleared.");
    qc.invalidateQueries({ queryKey: ["admin-student", id] });
    setResetOpen(false);
  }

  if (!Number.isFinite(id)) {
    return <p className="text-sm text-gray-500">Invalid student.</p>;
  }

  if (isLoading || !student) {
    return <p className="text-sm text-gray-500">Loading…</p>;
  }

  const u = student.user;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/students" className="text-sm text-gray-500 hover:underline">
            ← Students
          </Link>
          <h1 className="mt-2 text-2xl font-bold">{student.roll_number}</h1>
          <p className="mt-1 text-gray-600 dark:text-gray-400">
            {u.first_name} {u.last_name} · {u.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/students/${id}/edit`} className="btn-secondary">
            Edit
          </Link>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setResetOpen(true)}
          >
            Reset face
          </button>
          <button
            type="button"
            className="btn-secondary text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
            onClick={() => setDelOpen(true)}
          >
            Delete
          </button>
        </div>
      </div>

      <dl className="mt-8 grid max-w-xl gap-3 text-sm">
        <Row label="Face enrollment" value={student.is_face_enrolled ? "Yes" : "No"} />
        <Row label="Program" value={student.program || "—"} />
        <Row label="Department" value={student.department || "—"} />
        <Row label="Section" value={formatStudentSectionLine(student.section)} />
        <Row
          label="Batch"
          value={
            student.batch_year
              ? `${student.season} ${student.batch_year}`
              : "—"
          }
        />
        <Row label="Semester" value={student.semester ? String(student.semester) : "—"} />
        <Row label="Phone" value={u.phone || "—"} />
        <Row label="Address" value={student.address || "—"} />
        <Row label="Guardian" value={student.guardian_name || "—"} />
        <Row label="Guardian phone" value={student.guardian_phone || "—"} />
      </dl>

      <ConfirmDialog
        open={delOpen}
        onClose={() => setDelOpen(false)}
        onConfirm={remove}
        danger
        title="Delete this student?"
        description="This removes the user account, profile, and face embeddings."
        confirmLabel="Delete"
      />
      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={resetFace}
        title="Clear face enrollment?"
        description="The student can register their face again from Register face."
        confirmLabel="Clear"
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-4 border-b border-gray-100 py-2 dark:border-gray-800">
      <dt className="w-40 shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0">{value}</dd>
    </div>
  );
}
