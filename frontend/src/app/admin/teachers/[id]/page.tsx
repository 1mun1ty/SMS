"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Teacher } from "@/lib/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";

const DESIGNATION_LABEL: Record<string, string> = {
  lecturer: "Lecturer",
  asst_prof: "Assistant Professor",
  assoc_prof: "Associate Professor",
  professor: "Professor",
  hod: "Head of Department",
};

export default function AdminTeacherDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const router = useRouter();
  const qc = useQueryClient();
  const [delOpen, setDelOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const { data: teacher, isLoading } = useQuery({
    queryKey: ["admin-teacher", id],
    queryFn: async () => {
      const { data } = await api.get<Teacher>(`/teachers/${id}/`);
      return data;
    },
    enabled: Number.isFinite(id),
  });

  async function remove() {
    await api.delete(`/teachers/${id}/`);
    toast.success("Teacher removed.");
    qc.invalidateQueries({ queryKey: ["admin-teachers"] });
    router.push("/admin/teachers");
  }

  async function resetFace() {
    await api.post(`/teachers/${id}/reset_face/`);
    toast.success("Face enrollment cleared.");
    qc.invalidateQueries({ queryKey: ["admin-teacher", id] });
    setResetOpen(false);
  }

  if (!Number.isFinite(id)) {
    return <p className="text-sm text-gray-500">Invalid teacher.</p>;
  }

  if (isLoading || !teacher) {
    return <p className="text-sm text-gray-500">Loading…</p>;
  }

  const u = teacher.user;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/teachers" className="text-sm text-gray-500 hover:underline">
            ← Teachers
          </Link>
          <h1 className="mt-2 text-2xl font-bold">{teacher.employee_id}</h1>
          <p className="mt-1 text-gray-600 dark:text-gray-400">
            {u.first_name} {u.last_name} · {u.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/teachers/${id}/edit`} className="btn-secondary">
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
        <Row label="Face enrollment" value={teacher.is_face_enrolled ? "Yes" : "No"} />
        <Row label="Department" value={teacher.department || "—"} />
        <Row
          label="Designation"
          value={DESIGNATION_LABEL[teacher.designation] ?? teacher.designation}
        />
        <Row label="Qualification" value={teacher.qualification || "—"} />
        <Row label="Specialization" value={teacher.specialization || "—"} />
        <Row label="Join date" value={teacher.join_date || "—"} />
        <Row label="Phone" value={u.phone || "—"} />
        <Row label="Address" value={teacher.address || "—"} />
      </dl>

      <ConfirmDialog
        open={delOpen}
        onClose={() => setDelOpen(false)}
        onConfirm={remove}
        danger
        title="Delete this teacher?"
        description="This removes the user account and faculty profile."
        confirmLabel="Delete"
      />
      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={resetFace}
        title="Clear face enrollment?"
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
