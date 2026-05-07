"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { Student } from "@/lib/types";

interface PagedResponse<T> {
  results: T[];
}

interface AttendanceReport {
  student_id: number;
  totals: { total: number; present: number; absent: number; late: number };
  attendance_percentage: number;
}

export default function PortalMyAttendancePage() {
  const user = useAuthStore((s) => s.user);

  const { data: studentResp } = useQuery({
    queryKey: ["me-student", user?.id],
    enabled: !!user && user.role === "student",
    queryFn: async () => {
      const { data } = await api.get<PagedResponse<Student>>(
        `/students/?user=${user!.id}`,
      );
      return data.results[0] ?? null;
    },
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ["my-attendance", studentResp?.id],
    enabled: !!studentResp && user?.role === "student",
    queryFn: async () => {
      const { data } = await api.get<AttendanceReport>(
        `/reports/students/${studentResp!.id}/attendance/`,
      );
      return data;
    },
  });

  if (user?.role !== "student") {
    return (
      <div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          This page is for students. Teachers manage attendance from{" "}
          <Link href="/portal/attendance" className="font-medium text-brand-600 hover:underline">
            Attendance
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div>
      <Link
        href="/portal"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
        Back to home
      </Link>

      <h1 className="text-2xl font-bold">My attendance</h1>
      <p className="text-sm text-gray-500">
        Summary from marked sessions — loaded only on this page.
      </p>

      {!studentResp ? (
        <div className="mt-8 card">
          <p className="text-sm text-gray-500">
            No student profile linked to your account yet. Please contact your
            administrator.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="card">
              <div className="text-sm text-gray-500">Attendance %</div>
              <div className="mt-2 text-3xl font-bold text-brand-600">
                {isLoading ? "…" : `${report?.attendance_percentage ?? 0}%`}
              </div>
            </div>
            <div className="card">
              <div className="text-sm text-gray-500">Present</div>
              <div className="mt-2 text-3xl font-bold text-emerald-600">
                {report?.totals.present ?? 0}
              </div>
            </div>
            <div className="card">
              <div className="text-sm text-gray-500">Late</div>
              <div className="mt-2 text-3xl font-bold text-amber-600">
                {report?.totals.late ?? 0}
              </div>
            </div>
            <div className="card">
              <div className="text-sm text-gray-500">Absent</div>
              <div className="mt-2 text-3xl font-bold text-red-600">
                {report?.totals.absent ?? 0}
              </div>
            </div>
          </div>

          <div className="mt-8 card">
            <h2 className="text-lg font-semibold">Profile</h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-gray-500">Roll #</dt>
                <dd className="font-mono">{studentResp.roll_number}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Program</dt>
                <dd>{studentResp.program || "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Department</dt>
                <dd>{studentResp.department || "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Batch</dt>
                <dd>
                  {studentResp.batch_year
                    ? `${studentResp.season}${String(studentResp.batch_year).slice(-2)}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">Semester</dt>
                <dd>{studentResp.semester ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Face enrolled</dt>
                <dd>{studentResp.is_face_enrolled ? "Yes" : "No"}</dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </div>
  );
}
