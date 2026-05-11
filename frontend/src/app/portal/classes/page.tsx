"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { Paginated, ScheduledClass } from "@/lib/types";
import {
  WEEKDAY_LABELS,
  formatScheduleTime,
  scheduledClassSubject,
} from "@/lib/scheduling";
import { useAuthStore } from "@/store/auth";

export default function TeacherScheduleListPage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (role === "student") router.replace("/portal");
  }, [role, router]);

  const { data, isLoading } = useQuery({
    queryKey: ["scheduled-classes"],
    queryFn: async () => {
      const { data } = await api.get<Paginated<ScheduledClass>>(
        "/scheduling/scheduled-classes/",
      );
      return data;
    },
    enabled: role === "teacher",
  });

  const sortedRows = useMemo(() => {
    const list = [...(data?.results ?? [])];
    list.sort((a, b) => {
      const tb = Date.parse(b.updated_at);
      const ta = Date.parse(a.updated_at);
      if (tb !== ta) return tb - ta;
      return b.id - a.id;
    });
    return list;
  }, [data?.results]);

  if (role === "student") return null;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Weekly schedule</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Classes you teach — open a row for the section roster. Rows are ordered with the most
            recently updated class at the top (new or edited slots surface first).
          </p>
        </div>
        <Link
          href="/portal/classes/new"
          className="btn-primary inline-flex items-center gap-2"
        >
          <Plus className="h-4 w-4" />
          Schedule class
        </Link>
      </div>

      <div className="mt-8 card overflow-hidden p-0">
        <table className="min-w-full divide-y dark:divide-gray-800">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr className="text-left text-xs font-semibold uppercase text-gray-500">
              <th className="px-6 py-3">Subject</th>
              <th className="px-6 py-3">Section</th>
              <th className="px-6 py-3">Room</th>
              <th className="px-6 py-3">Day</th>
              <th className="px-6 py-3">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y text-sm dark:divide-gray-800">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="px-6 py-6 text-center text-gray-500">
                  Loading…
                </td>
              </tr>
            ) : sortedRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-6 text-center text-gray-500">
                  No classes scheduled yet.
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => (
                <tr key={row.id} className="hover:bg-gray-50 dark:hover:bg-gray-900/60">
                  <td className="px-6 py-4 font-medium">
                    <Link
                      href={`/portal/classes/${row.id}`}
                      className="text-brand-700 hover:underline dark:text-brand-300"
                    >
                      {scheduledClassSubject(row)}
                    </Link>
                  </td>
                  <td className="px-6 py-4">
                    {row.section_detail.department}{" "}
                    {row.section_detail.program} · batch{" "}
                    {row.section_detail.batch_year} {row.section_detail.season}{" "}
                    · sem {row.section_detail.semester}-{row.section_detail.label}
                  </td>
                  <td className="px-6 py-4">{row.room_detail.code}</td>
                  <td className="px-6 py-4">
                    {WEEKDAY_LABELS[row.day_of_week] ?? row.day_of_week}
                  </td>
                  <td className="px-6 py-4">
                    {formatScheduleTime(row.start_time)}–
                    {formatScheduleTime(row.end_time)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
