"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { Student } from "@/lib/types";

export default function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [showDelete, setShowDelete] = useState(false);
  const [showReset, setShowReset] = useState(false);

  const { data: student, isLoading } = useQuery({
    queryKey: ["student", id],
    queryFn: async () => {
      const { data } = await api.get<Student>(`/students/${id}/`);
      return data;
    },
  });

  const delMutation = useMutation({
    mutationFn: async () => api.delete(`/students/${id}/`),
    onSuccess: () => {
      toast.success("Student deleted");
      qc.invalidateQueries({ queryKey: ["students"] });
      router.push("/dashboard/students");
    },
    onError: () => toast.error("Delete failed"),
  });

  const resetFaceMutation = useMutation({
    mutationFn: async () => api.post(`/students/${id}/reset_face/`),
    onSuccess: () => {
      toast.success("Face enrollment cleared. Student can re-enroll.");
      qc.invalidateQueries({ queryKey: ["student", id] });
      qc.invalidateQueries({ queryKey: ["students"] });
      setShowReset(false);
    },
    onError: () => toast.error("Could not reset face"),
  });

  if (isLoading) {
    return <div className="text-sm text-gray-500">Loading…</div>;
  }
  if (!student) {
    return (
      <div className="card">
        <p className="text-sm">Student not found.</p>
        <Link href="/dashboard/students" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/students" className="btn-ghost">
          <ArrowLeft className="h-4 w-4" /> Back to students
        </Link>
        <div className="flex gap-2">
          <Link
            href={`/dashboard/students/${student.id}/edit`}
            className="btn-secondary"
          >
            <Pencil className="h-4 w-4" /> Edit
          </Link>
          <button
            onClick={() => setShowReset(true)}
            disabled={!student.is_face_enrolled}
            className="btn-secondary"
          >
            <RefreshCw className="h-4 w-4" /> Reset face
          </button>
          <button onClick={() => setShowDelete(true)} className="btn-danger">
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            <div className="grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-4xl font-bold text-white">
              {(student.user.first_name[0] ?? "S") +
                (student.user.last_name[0] ?? "")}
            </div>
            <h1 className="mt-4 text-xl font-semibold">
              {student.user.first_name} {student.user.last_name}
            </h1>
            <p className="mt-1 font-mono text-sm text-gray-500">
              {student.roll_number}
            </p>
            <span
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                student.is_face_enrolled
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {student.is_face_enrolled ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Face enrolled
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" /> Face pending
                </>
              )}
            </span>
          </div>

          <div className="mt-6 space-y-2 text-sm">
            <Row icon={<Mail className="h-4 w-4" />} label={student.user.email} />
            {student.user.phone && (
              <Row
                icon={<Phone className="h-4 w-4" />}
                label={student.user.phone}
              />
            )}
            {student.address && (
              <Row
                icon={<MapPin className="h-4 w-4" />}
                label={student.address}
              />
            )}
          </div>
        </div>

        <div className="card lg:col-span-2">
          <h2 className="text-base font-semibold">Academic profile</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Department" value={student.department} />
            <Field label="Program" value={student.program} />
            <Field
              label="Batch"
              value={
                student.batch_year && student.season
                  ? `${student.season} ${student.batch_year}`
                  : null
              }
            />
            <Field
              label="Current semester"
              value={student.semester ? String(student.semester) : null}
            />
            <Field
              label="Date of birth"
              value={student.date_of_birth}
            />
            <Field
              label="Joined"
              value={new Date(student.created_at).toLocaleDateString()}
            />
          </div>

          <div className="mt-8 border-t pt-6">
            <h2 className="text-base font-semibold">Guardian</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Name" value={student.guardian_name} />
              <Field label="Phone" value={student.guardian_phone} />
            </div>
          </div>

          <div className="mt-8 border-t pt-6">
            <h2 className="text-base font-semibold">Enrolled courses</h2>
            {student.courses.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">
                No courses enrolled yet.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {student.courses.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-lg border px-3 py-1 text-sm"
                  >
                    <span className="font-mono text-xs text-gray-500">
                      {c.code}
                    </span>{" "}
                    {c.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={async () => {
          await delMutation.mutateAsync();
        }}
        danger
        title={`Delete ${student.roll_number}?`}
        description={`This will permanently remove ${student.user.first_name} ${student.user.last_name}, their face enrollment, attendance, and detection history. This cannot be undone.`}
        confirmLabel="Delete student"
      />

      <ConfirmDialog
        open={showReset}
        onClose={() => setShowReset(false)}
        onConfirm={async () => {
          await resetFaceMutation.mutateAsync();
        }}
        title="Reset face enrollment?"
        description="This removes stored face enrollment for this student. They'll need to register again via the face registration page using their roll number."
        confirmLabel="Reset face"
      />
    </div>
  );
}

function Row({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
      <span className="text-gray-400">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-gray-500">
        {label}
      </div>
      <div className="mt-1 text-sm font-medium">{value || "—"}</div>
    </div>
  );
}
