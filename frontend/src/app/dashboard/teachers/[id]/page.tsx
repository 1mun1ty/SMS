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
import { useAuthStore } from "@/store/auth";
import type { Teacher } from "@/lib/types";

const DESIGNATION_LABEL: Record<Teacher["designation"], string> = {
  lecturer: "Lecturer",
  asst_prof: "Assistant Professor",
  assoc_prof: "Associate Professor",
  professor: "Professor",
  hod: "Head of Department",
};

export default function TeacherDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [showDelete, setShowDelete] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const isAdmin = useAuthStore((s) => s.user?.role === "admin");

  const { data: teacher, isLoading } = useQuery({
    queryKey: ["teacher", id],
    queryFn: async () => {
      const { data } = await api.get<Teacher>(`/teachers/${id}/`);
      return data;
    },
  });

  const delMutation = useMutation({
    mutationFn: async () => api.delete(`/teachers/${id}/`),
    onSuccess: () => {
      toast.success("Teacher deleted");
      qc.invalidateQueries({ queryKey: ["teachers"] });
      router.push("/dashboard/teachers");
    },
    onError: () => toast.error("Delete failed"),
  });

  const resetFaceMutation = useMutation({
    mutationFn: async () => api.post(`/teachers/${id}/reset_face/`),
    onSuccess: () => {
      toast.success("Face enrollment cleared. Teacher can re-enroll.");
      qc.invalidateQueries({ queryKey: ["teacher", id] });
      qc.invalidateQueries({ queryKey: ["teachers"] });
      setShowReset(false);
    },
    onError: () => toast.error("Could not reset face"),
  });

  if (isLoading) {
    return <div className="text-sm text-gray-500">Loading…</div>;
  }
  if (!teacher) {
    return (
      <div className="card">
        <p className="text-sm">Teacher not found.</p>
        <Link href="/dashboard/teachers" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/teachers" className="btn-ghost">
          <ArrowLeft className="h-4 w-4" /> Back to teachers
        </Link>
        {isAdmin && (
          <div className="flex gap-2">
            <Link
              href={`/dashboard/teachers/${teacher.id}/edit`}
              className="btn-secondary"
            >
              <Pencil className="h-4 w-4" /> Edit
            </Link>
            <button
              onClick={() => setShowReset(true)}
              disabled={!teacher.is_face_enrolled}
              className="btn-secondary"
            >
              <RefreshCw className="h-4 w-4" /> Reset face
            </button>
            <button onClick={() => setShowDelete(true)} className="btn-danger">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            <div className="grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-purple-500 to-purple-700 text-4xl font-bold text-white">
              {(teacher.user.first_name[0] ?? "T") +
                (teacher.user.last_name[0] ?? "")}
            </div>
            <h1 className="mt-4 text-xl font-semibold">
              {teacher.user.first_name} {teacher.user.last_name}
            </h1>
            <p className="mt-1 font-mono text-sm text-gray-500">
              {teacher.employee_id}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {DESIGNATION_LABEL[teacher.designation]}
            </p>
            <span
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                teacher.is_face_enrolled
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {teacher.is_face_enrolled ? (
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
            <Row
              icon={<Mail className="h-4 w-4" />}
              label={teacher.user.email}
            />
            {teacher.user.phone && (
              <Row
                icon={<Phone className="h-4 w-4" />}
                label={teacher.user.phone}
              />
            )}
            {teacher.address && (
              <Row
                icon={<MapPin className="h-4 w-4" />}
                label={teacher.address}
              />
            )}
          </div>
        </div>

        <div className="card lg:col-span-2">
          <h2 className="text-base font-semibold">Professional profile</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Department" value={teacher.department} />
            <Field
              label="Designation"
              value={DESIGNATION_LABEL[teacher.designation]}
            />
            <Field label="Qualification" value={teacher.qualification} />
            <Field label="Specialization" value={teacher.specialization} />
            <Field label="Joined on" value={teacher.join_date} />
            <Field
              label="Date of birth"
              value={teacher.date_of_birth}
            />
            <Field
              label="Added"
              value={new Date(teacher.created_at).toLocaleDateString()}
            />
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
        title={`Delete ${teacher.employee_id}?`}
        description={`This will permanently remove ${teacher.user.first_name} ${teacher.user.last_name}, their face enrollment, and unassign any courses they teach. This cannot be undone.`}
        confirmLabel="Delete teacher"
      />

      <ConfirmDialog
        open={showReset}
        onClose={() => setShowReset(false)}
        onConfirm={async () => {
          await resetFaceMutation.mutateAsync();
        }}
        title="Reset face enrollment?"
        description="This removes stored face enrollment for this teacher. They'll need to register again via the face registration page using their employee ID."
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

function Field({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-gray-500">
        {label}
      </div>
      <div className="mt-1 text-sm font-medium">{value || "—"}</div>
    </div>
  );
}
