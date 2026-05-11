"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { Teacher } from "@/lib/types";

interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export default function AdminTeachersPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-teachers", page, search],
    queryFn: async () => {
      const { data } = await api.get<Paginated<Teacher>>("/teachers/", {
        params: { page, search: search.trim() || undefined },
      });
      return data;
    },
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.count / 20)) : 1;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Teachers</h1>
          <p className="mt-1 text-sm text-gray-500">
            Faculty accounts and employee IDs.
          </p>
        </div>
        <Link href="/admin/teachers/new" className="btn-primary inline-flex items-center gap-2">
          <Plus className="h-4 w-4" />
          Add teacher
        </Link>
      </div>

      <div className="mt-6 flex max-w-md gap-2">
        <input
          type="search"
          placeholder="Search employee ID, name…"
          className="input flex-1"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <div className="mt-6 card overflow-hidden p-0">
        {isLoading ? (
          <p className="p-6 text-sm text-gray-500">Loading…</p>
        ) : !data?.results.length ? (
          <p className="p-6 text-sm text-gray-500">No teachers found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">
                    Employee ID
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">
                    Name
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">
                    Department
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-gray-500">
                    Face
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white dark:divide-gray-800 dark:bg-gray-950">
                {data.results.map((t) => (
                  <tr
                    key={t.id}
                    className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-900"
                    onClick={() => router.push(`/admin/teachers/${t.id}`)}
                  >
                    <td className="px-4 py-3 font-mono text-sm">{t.employee_id}</td>
                    <td className="px-4 py-3 text-sm">
                      {t.user.first_name} {t.user.last_name}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                      {t.department}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {t.is_face_enrolled ? (
                        <span className="text-green-600 dark:text-green-400">Enrolled</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data && data.count > 20 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button
            type="button"
            className="btn-secondary disabled:opacity-40"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className="text-gray-500">
            Page {page} of {totalPages} ({data.count} total)
          </span>
          <button
            type="button"
            className="btn-secondary disabled:opacity-40"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
