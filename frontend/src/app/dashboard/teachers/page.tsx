"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useAuthStore } from "@/store/auth";
import type { Teacher } from "@/lib/types";

interface PagedResponse<T> {
  count: number;
  results: T[];
}

const DESIGNATION_LABEL: Record<Teacher["designation"], string> = {
  lecturer: "Lecturer",
  asst_prof: "Assistant Prof.",
  assoc_prof: "Associate Prof.",
  professor: "Professor",
  hod: "HOD",
};

export default function TeachersPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState<Teacher | null>(null);
  const isAdmin = useAuthStore((s) => s.user?.role === "admin");

  const { data, isLoading } = useQuery({
    queryKey: ["teachers", search],
    queryFn: async () => {
      const { data } = await api.get<PagedResponse<Teacher>>("/teachers/", {
        params: search ? { search } : undefined,
      });
      return data;
    },
  });

  async function deleteTeacher(teacher: Teacher) {
    try {
      await api.delete(`/teachers/${teacher.id}/`);
      toast.success(`${teacher.employee_id} deleted`);
      qc.invalidateQueries({ queryKey: ["teachers"] });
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
          <h1 className="text-2xl font-bold">Teachers</h1>
          <p className="text-sm text-gray-500">
            Admin creates teachers with an employee ID. Teachers then register
            their face against it.
          </p>
        </div>
        {isAdmin && (
          <Link href="/dashboard/teachers/new" className="btn-primary">
            <Plus className="h-4 w-4" /> Add Teacher
          </Link>
        )}
      </div>

      <div className="mt-6">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            className="input pl-10"
            placeholder="Search name, email, emp id…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="mt-4 card overflow-hidden p-0">
        <table className="min-w-full divide-y">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr className="text-left text-xs font-semibold uppercase text-gray-500">
              <th className="px-6 py-3">Employee ID</th>
              <th className="px-6 py-3">Name</th>
              <th className="px-6 py-3">Designation</th>
              <th className="px-6 py-3">Department</th>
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
                    ? `No teachers match "${search}"`
                    : "No teachers yet. Add one to get started."}
                </td>
              </tr>
            ) : (
              data?.results.map((t) => (
                <tr
                  key={t.id}
                  className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-900/50"
                  onClick={() => router.push(`/dashboard/teachers/${t.id}`)}
                >
                  <td className="px-6 py-4 font-mono">{t.employee_id}</td>
                  <td className="px-6 py-4">
                    <div className="font-medium">
                      {t.user.first_name} {t.user.last_name}
                    </div>
                    <div className="text-xs text-gray-500">{t.user.email}</div>
                  </td>
                  <td className="px-6 py-4">
                    {DESIGNATION_LABEL[t.designation]}
                  </td>
                  <td className="px-6 py-4">{t.department || "—"}</td>
                  <td className="px-6 py-4">
                    <span
                      className={
                        t.is_face_enrolled
                          ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700"
                          : "rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700"
                      }
                    >
                      {t.is_face_enrolled ? "Enrolled" : "Pending"}
                    </span>
                  </td>
                  <td
                    className="px-6 py-4 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`/dashboard/teachers/${t.id}`}
                        className="btn-icon"
                        title="View"
                      >
                        <Eye className="h-4 w-4" />
                      </Link>
                      {isAdmin && (
                        <>
                          <Link
                            href={`/dashboard/teachers/${t.id}/edit`}
                            className="btn-icon"
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4" />
                          </Link>
                          <button
                            onClick={() => setToDelete(t)}
                            className="btn-icon text-red-500 hover:!bg-red-50 hover:!text-red-600 dark:hover:!bg-red-950/30"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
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
        onConfirm={() => toDelete && deleteTeacher(toDelete)}
        danger
        title={`Delete ${toDelete?.employee_id ?? "teacher"}?`}
        description={
          toDelete
            ? `This will permanently remove ${toDelete.user.first_name} ${toDelete.user.last_name} (${toDelete.user.email}), their face enrollment, and any courses they teach will be unassigned. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete"
      />
    </div>
  );
}
