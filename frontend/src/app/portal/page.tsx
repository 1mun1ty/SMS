"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Camera, ClipboardList, FileText } from "lucide-react";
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

export default function PortalHome() {
  const user = useAuthStore((s) => s.user);
  const isTeacher = user?.role === "teacher";

  const { data: studentResp } = useQuery({
    queryKey: ["me-student", user?.id],
    enabled: !!user && !isTeacher,
    queryFn: async () => {
      const { data } = await api.get<PagedResponse<Student>>(
        `/students/?user=${user!.id}`,
      );
      return data.results[0] ?? null;
    },
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ["my-attendance", studentResp?.id],
    enabled: !!studentResp && !isTeacher,
    queryFn: async () => {
      const { data } = await api.get<AttendanceReport>(
        `/reports/students/${studentResp!.id}/attendance/`,
      );
      return data;
    },
  });

  if (isTeacher) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Teacher Portal</h1>
        <p className="text-sm text-gray-500">
          Welcome, {user?.first_name}. Use the tools below.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <QuickLink
            href="/portal/monitoring"
            icon={Camera}
            title="Live Monitor"
            desc="Start sessions and view incidents."
          />
          <QuickLink
            href="/portal/attendance"
            icon={ClipboardList}
            title="Attendance"
            desc="View and manage attendance records."
          />
          <QuickLink
            href="/portal/reports"
            icon={FileText}
            title="Reports"
            desc="Analytics and exports."
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">My Attendance</h1>
      <p className="text-sm text-gray-500">
        Welcome, {user?.first_name}. Here&apos;s your attendance summary.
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

function QuickLink({
  href,
  icon: Icon,
  title,
  desc,
}: {
  href: string;
  icon: React.ElementType;
  title: string;
  desc: string;
}) {
  return (
    <Link href={href} className="card block hover:shadow-md transition-shadow">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg bg-brand-600 text-white">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="font-semibold">{title}</div>
          <div className="text-sm text-gray-500">{desc}</div>
        </div>
      </div>
    </Link>
  );
}
