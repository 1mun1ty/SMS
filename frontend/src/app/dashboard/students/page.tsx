"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { Student } from "@/lib/types";

interface PagedResponse<T> {
  count: number;
  results: T[];
}

export default function StudentsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState<Student | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["students", search],
    queryFn: async () => {
      const { data } = await api.get<PagedResponse<Student>>("/students/", {
        params: search ? { search } : undefined,
      });
      return data;
    },
  });

  async function deleteStudent(student: Student) {
    try {
      await api.delete(`/students/${student.id}/`);
      toast.success(`${student.roll_number} deleted`);
      qc.invalidateQueries({ queryKey: ["students"] });
    } catch {
      toast.error("Delete failed.");
    } finally {
      setToDelete(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Students</h1>
          <p className="text-sm text-gray-500">
            Admin creates students with a roll number. Students then register
            their face against it.
          </p>
        </div>
        <Link href="/dashboard/students/new" className="btn-primary">
          <Plus className="h-4 w-4" /> Add Student
        </Link>
      </div>

      <div className="mt-6">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            className="input pl-10"
            placeholder="Search name, email, roll #…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="mt-4 card overflow-hidden p-0">
        <table className="min-w-full divide-y">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr className="text-left text-xs font-semibold uppercase text-gray-500">
              <th className="px-6 py-3">Roll #</th>
              <th className="px-6 py-3">Name</th>
              <th className="px-6 py-3">Program</th>
              <th className="px-6 py-3">Semester</th>
              <th className="px-6 py-3">Face</th>
              <th className="px-6 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y text-sm">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-6 py-6 text-center text-gray-500">
                  Loading…
                </td>
              </tr>
            ) : (data?.results ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-6 text-center text-gray-500">
                  {search
                    ? `No students match "${search}"`
                    : "No students yet. Add one to get started."}
                </td>
              </tr>
            ) : (
              data?.results.map((s) => (
                <tr
                  key={s.id}
                  className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-900/50"
                  onClick={() => router.push(`/dashboard/students/${s.id}`)}
                >
                  <td className="px-6 py-4 font-mono">{s.roll_number}</td>
                  <td className="px-6 py-4">
                    <div className="font-medium">
                      {s.user.first_name} {s.user.last_name}
                    </div>
                    <div className="text-xs text-gray-500">{s.user.email}</div>
                  </td>
                  <td className="px-6 py-4">
                    {s.program || "—"}
                    {s.batch_year ? (
                      <span className="block text-xs text-gray-500">
                        {s.season}
                        {String(s.batch_year).slice(-2)}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-6 py-4">{s.semester ?? "—"}</td>
                  <td className="px-6 py-4">
                    <span
                      className={
                        s.is_face_enrolled
                          ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700"
                          : "rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700"
                      }
                    >
                      {s.is_face_enrolled ? "Enrolled" : "Pending"}
                    </span>
                  </td>
                  <td
                    className="px-6 py-4 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`/dashboard/students/${s.id}`}
                        className="btn-icon"
                        title="View"
                      >
                        <Eye className="h-4 w-4" />
                      </Link>
                      <Link
                        href={`/dashboard/students/${s.id}/edit`}
                        className="btn-icon"
                        title="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </Link>
                      <button
                        onClick={() => setToDelete(s)}
                        className="btn-icon text-red-500 hover:!bg-red-50 hover:!text-red-600 dark:hover:!bg-red-950/30"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={() => toDelete && deleteStudent(toDelete)}
        danger
        title={`Delete ${toDelete?.roll_number ?? "student"}?`}
        description={
          toDelete
            ? `This will permanently remove ${toDelete.user.first_name} ${toDelete.user.last_name} (${toDelete.user.email}), their face enrollment, attendance records, and detection history. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete"
      />
    </div>
  );
}
