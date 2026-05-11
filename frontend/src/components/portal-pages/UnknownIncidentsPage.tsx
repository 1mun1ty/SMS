"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, RefreshCcw } from "lucide-react";
import { listUnknownIncidents } from "@/lib/unknownIncidents";

function fmt(ts: string): string {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return ts;
  }
}

export default function UnknownIncidentsPage() {
  const pathname = usePathname();
  const monitoringHome = pathname.startsWith("/admin")
    ? "/admin/monitoring"
    : "/portal/monitoring";
  const q = useQuery({
    queryKey: ["unknown-incidents"],
    queryFn: () => listUnknownIncidents({ limit: 50 }),
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <Link
              href={monitoringHome}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            <h1 className="text-2xl font-bold">Unknown reports</h1>
          </div>
          <p className="mt-2 text-sm text-gray-500">
            Snapshots captured when an unknown face/body was detected.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void q.refetch()}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"
          title="Refresh"
        >
          <RefreshCcw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {q.isLoading ? (
        <div className="text-sm text-gray-500">Loading…</div>
      ) : q.isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
          Failed to load reports.
        </div>
      ) : (q.data ?? []).length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-300">
          No unknown reports yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {(q.data ?? []).map((r) => (
            <div
              key={r.id}
              className="flex gap-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-950"
            >
              <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-gray-900 dark:ring-gray-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.annotated_snapshot || r.snapshot ? (
                  <img
                    src={r.annotated_snapshot || r.snapshot || ""}
                    alt={`Unknown incident ${r.id}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-xs text-gray-500">
                    No image
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                      Report #{r.id}
                    </div>
                    <div className="mt-0.5 text-xs text-gray-500">
                      {fmt(r.created_at)}
                    </div>
                  </div>
                  {r.snapshot && (
                    <a
                      href={r.snapshot}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="shrink-0 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-900"
                    >
                      Open
                    </a>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-gray-100 px-2 py-1 font-semibold text-gray-700 dark:bg-gray-900 dark:text-gray-200">
                    Faces: {r.faces_count}
                  </span>
                  <span className="rounded-full bg-gray-100 px-2 py-1 font-semibold text-gray-700 dark:bg-gray-900 dark:text-gray-200">
                    Bodies: {r.bodies_count}
                  </span>
                  <span className="rounded-full bg-gray-100 px-2 py-1 font-semibold text-gray-700 dark:bg-gray-900 dark:text-gray-200">
                    Camera: {r.camera ?? "—"}
                  </span>
                </div>

                <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700 dark:border-gray-800 dark:bg-gray-900/40 dark:text-gray-200">
                  <div className="font-semibold">Analysis</div>
                  <div className="mt-1 text-gray-600 dark:text-gray-300">
                    Face/body boxes are drawn on the image (annotated snapshot).
                    Open the report image for full detail.
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

