"use client";

import { useQuery } from "@tanstack/react-query";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";
import { api } from "@/lib/api";
import type { DashboardStats } from "@/lib/types";

const COLORS = ["#16a34a", "#f59e0b", "#dc2626"];

export default function ReportsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const { data } = await api.get<DashboardStats>("/reports/dashboard/");
      return data;
    },
  });

  const pieData = data
    ? [
        { name: "Present", value: data.attendance_breakdown.present },
        { name: "Late", value: data.attendance_breakdown.late },
        { name: "Absent", value: data.attendance_breakdown.absent },
      ]
    : [];

  return (
    <div>
      <h1 className="text-2xl font-bold">Reports</h1>
      <p className="text-sm text-gray-500">
        Attendance analytics across all sessions.
      </p>

      <div className="mt-8 card">
        <h2 className="text-lg font-semibold">Attendance distribution</h2>
        <div className="mt-4 h-80">
          {isLoading ? (
            <div className="grid h-full place-items-center text-sm text-gray-500">
              Loading…
            </div>
          ) : (
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={110}
                  label
                >
                  {pieData.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
