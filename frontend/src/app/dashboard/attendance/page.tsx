"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

interface AttendanceSession {
  id: number;
  course_detail: { code: string; name: string };
  date: string;
  start_time: string;
  records_count: number;
}

export default function AttendancePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["attendance-sessions"],
    queryFn: async () => {
      const { data } = await api.get<{ results: AttendanceSession[] }>(
        "/attendance/sessions/",
      );
      return data;
    },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold">Attendance</h1>
      <p className="text-sm text-gray-500">Scheduled class sessions.</p>

      <div className="mt-8 card overflow-hidden p-0">
        <table className="min-w-full divide-y">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr className="text-left text-xs font-semibold uppercase text-gray-500">
              <th className="px-6 py-3">Course</th>
              <th className="px-6 py-3">Date</th>
              <th className="px-6 py-3">Time</th>
              <th className="px-6 py-3">Records</th>
            </tr>
          </thead>
          <tbody className="divide-y text-sm">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-6 py-6 text-center text-gray-500">
                  Loading…
                </td>
              </tr>
            ) : (data?.results ?? []).length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-6 text-center text-gray-500">
                  No sessions scheduled.
                </td>
              </tr>
            ) : (
              data?.results.map((s) => (
                <tr key={s.id}>
                  <td className="px-6 py-4 font-medium">
                    {s.course_detail.code} — {s.course_detail.name}
                  </td>
                  <td className="px-6 py-4">{s.date}</td>
                  <td className="px-6 py-4">{s.start_time}</td>
                  <td className="px-6 py-4">{s.records_count}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
