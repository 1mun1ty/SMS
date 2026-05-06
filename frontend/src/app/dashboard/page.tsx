"use client";

import { useQuery } from "@tanstack/react-query";
import { Users, Camera, ScanFace, ClipboardCheck } from "lucide-react";
import { api } from "@/lib/api";
import type { DashboardStats } from "@/lib/types";

function StatCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="card flex items-center gap-4">
      <div className={`rounded-lg p-3 ${color}`}>
        <Icon className="h-6 w-6 text-white" />
      </div>
      <div>
        <div className="text-sm text-gray-500">{label}</div>
        <div className="text-2xl font-bold">{value}</div>
      </div>
    </div>
  );
}

export default function DashboardHome() {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const { data } = await api.get<DashboardStats>("/reports/dashboard/");
      return data;
    },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold">Overview</h1>
      <p className="text-sm text-gray-500">
        Summary of your monitoring system.
      </p>

      {isLoading ? (
        <div className="mt-8 text-sm text-gray-500">Loading…</div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Users}
              label="Students"
              value={data?.students ?? 0}
              color="bg-brand-600"
            />
            <StatCard
              icon={Camera}
              label="Monitoring Sessions"
              value={data?.monitoring_sessions ?? 0}
              color="bg-emerald-600"
            />
            <StatCard
              icon={ScanFace}
              label="Detections"
              value={data?.detections ?? 0}
              color="bg-amber-600"
            />
            <StatCard
              icon={ClipboardCheck}
              label="Attendance records"
              value={data?.attendance_records ?? 0}
              color="bg-purple-600"
            />
          </div>

          <div className="mt-8 card">
            <h2 className="text-lg font-semibold">Attendance breakdown</h2>
            <div className="mt-4 grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-3xl font-bold text-emerald-600">
                  {data?.attendance_breakdown.present ?? 0}
                </div>
                <div className="text-sm text-gray-500">Present</div>
              </div>
              <div>
                <div className="text-3xl font-bold text-amber-600">
                  {data?.attendance_breakdown.late ?? 0}
                </div>
                <div className="text-sm text-gray-500">Late</div>
              </div>
              <div>
                <div className="text-3xl font-bold text-red-600">
                  {data?.attendance_breakdown.absent ?? 0}
                </div>
                <div className="text-sm text-gray-500">Absent</div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
