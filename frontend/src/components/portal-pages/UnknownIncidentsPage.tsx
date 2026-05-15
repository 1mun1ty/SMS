"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, RefreshCcw, ExternalLink, X, ImageOff } from "lucide-react";
import { listUnknownIncidents } from "@/lib/unknownIncidents";
import { useState } from "react";

function fmt(ts: string): string {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return ts;
  }
}

// ─── colour legend matching backend ──────────────────────────────────────────
const LEGEND = [
  { color: "bg-red-500",    label: "Unknown face"   },
  { color: "bg-green-500",  label: "Known face"     },
  { color: "bg-amber-400",  label: "Body / person"  },
] as const;

// ─── Lightbox ────────────────────────────────────────────────────────────────
function Lightbox({
                    src,
                    alt,
                    onClose,
                  }: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="max-h-[85vh] max-w-[88vw] rounded-xl object-contain"
        />
        <button
          onClick={onClose}
          className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
          title="Close"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

// ─── Single incident card ────────────────────────────────────────────────────
function IncidentCard({ r }: { r: ReturnType<typeof listUnknownIncidents> extends Promise<infer T> ? T extends (infer U)[] ? U : never : never }) {
  const [lightbox, setLightbox] = useState<string | null>(null);

  // Prefer the annotated snapshot (has drawn boxes); fall back to raw snapshot
  const displaySrc  = r.annotated_snapshot || r.snapshot || null;
  const fullviewSrc = r.annotated_snapshot || r.snapshot || null;

  return (
    <>
      {lightbox && (
        <Lightbox
          src={lightbox}
          alt={`Unknown incident ${r.id} – annotated`}
          onClose={() => setLightbox(null)}
        />
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-950 sm:flex-row sm:gap-4">

        {/* ── Snapshot thumbnail (click → lightbox) ── */}
        <button
          type="button"
          title={displaySrc ? "Click to enlarge annotated snapshot" : undefined}
          disabled={!displaySrc}
          onClick={() => displaySrc && setLightbox(displaySrc)}
          className={[
            "relative shrink-0 overflow-hidden rounded-lg ring-1",
            "h-36 w-full sm:h-32 sm:w-40",           // wider thumbnail
            "bg-gray-100 dark:bg-gray-900",
            "ring-gray-200 dark:ring-gray-800",
            displaySrc
              ? "cursor-zoom-in transition hover:ring-2 hover:ring-blue-400"
              : "cursor-default",
          ].join(" ")}
        >
          {displaySrc ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displaySrc}
                alt={`Incident ${r.id}`}
                className="h-full w-full object-cover"
              />
              {/* "annotated" badge */}
              {r.annotated_snapshot && (
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                  Annotated
                </span>
              )}
            </>
          ) : (
            <div className="grid h-full w-full place-items-center gap-1 text-gray-400">
              <ImageOff className="h-6 w-6" />
              <span className="text-xs">No image</span>
            </div>
          )}
        </button>

        {/* ── Metadata ── */}
        <div className="min-w-0 flex-1">

          {/* Header row */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                Report #{r.id}
              </div>
              <div className="mt-0.5 text-xs text-gray-500">{fmt(r.created_at)}</div>
            </div>

            {/* Open button → annotated version first, raw as fallback */}
            {(r.annotated_snapshot || r.snapshot) && (
              <a
                href={r.annotated_snapshot || r.snapshot || ""}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-900"
              >
                <ExternalLink className="h-3 w-3" />
                Open
              </a>
            )}
          </div>

          {/* Stats pills */}
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-red-100 px-2 py-1 font-semibold text-red-700 dark:bg-red-900/30 dark:text-red-300">
              Faces: {r.faces_count}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-1 font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
              Bodies: {r.bodies_count}
            </span>
            <span className="rounded-full bg-gray-100 px-2 py-1 font-semibold text-gray-700 dark:bg-gray-900 dark:text-gray-200">
              Camera: {r.camera ?? "—"}
            </span>
          </div>

          {/* Annotation key */}
          <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-800 dark:bg-gray-900/40">
            <div className="mb-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
              Detection overlay key
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {LEGEND.map(({ color, label }) => (
                <span key={label} className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
                  <span className={`inline-block h-3 w-3 rounded-sm ${color}`} />
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────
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
      {/* ── Header ── */}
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
            Annotated snapshots captured when an unknown face or body was
            detected. Click any image to enlarge.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void q.refetch()}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"
          title="Refresh"
        >
          <RefreshCcw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* ── Body ── */}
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
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {(q.data ?? []).map((r) => (
            <IncidentCard key={r.id} r={r} />
          ))}
        </div>
      )}
    </div>
  );
}
