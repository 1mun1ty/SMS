"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Camera as CameraIcon,
  GraduationCap,
  LayoutDashboard,
  LayoutGrid,
  List,
  Map,
  PlayCircle,
  RefreshCw,
  Settings,
  Users,
  Video,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Camera } from "@/lib/types";
import type { CameraLiveMetrics } from "@/components/monitoring/CameraTile";

export type TimelineEventType = "motion" | "temp" | "normal" | "person";

export type TimelineEvent = {
  id: string;
  ts: number;
  type: TimelineEventType;
  cameraName: string;
  label: string;
  userId?: number;
};

export type SystemAlert = {
  id: string;
  ts: number;
  kind: "motion" | "temp";
  cameraName: string;
  message: string;
};

const TIMELINE_BAR: Record<TimelineEventType, string> = {
  motion: "bg-[#FF3B3B]",
  temp: "bg-[#FFB300]",
  normal: "bg-[rgba(240,242,245,0.35)]",
  person: "bg-[#FF7A59]",
};

const TIMELINE_DOT: Record<TimelineEventType, string> = {
  motion: "bg-[#FF3B3B]",
  temp: "bg-[#FFB300]",
  normal: "bg-[rgba(240,242,245,0.35)]",
  person: "bg-[#FF7A59]",
};

function formatClock(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

type NavDef = { href: string; label: string; icon: typeof LayoutDashboard };

const TOP_NAV: NavDef[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/monitoring", label: "Live View", icon: Video },
];

const ADMIN_NAV: NavDef[] = [
  { href: "/dashboard/students", label: "Students", icon: Users },
  { href: "/dashboard/teachers", label: "Teachers", icon: GraduationCap },
];

const MORE_NAV: NavDef[] = [
  { href: "#", label: "Playback", icon: PlayCircle },
  { href: "#", label: "Events", icon: Bell },
  { href: "#", label: "Maps", icon: Map },
  { href: "#", label: "Settings", icon: Settings },
];

type Props = {
  cameras: Camera[];
  metrics: Map<number, CameraLiveMetrics>;
  timelineEvents: TimelineEvent[];
  systemAlerts: SystemAlert[];
  viewMode: "grid" | "list";
  onViewModeChange: (m: "grid" | "list") => void;
  showOverlay: boolean;
  onToggleOverlay: () => void;
  onAddCamera: () => void;
  onRefresh: () => void;
  onOpenDirectory?: () => void;
  operatorName: string;
  operatorRole?: string | null;
  operatorAvatarUrl?: string | null;
  isAdmin?: boolean;
  pageTitle?: string;
  children: React.ReactNode;
  onTimelineEventClick?: (e: TimelineEvent) => void;
};

export function SurveillanceLiveLayout({
  cameras,
  metrics,
  timelineEvents,
  systemAlerts,
  viewMode,
  onViewModeChange,
  showOverlay,
  onToggleOverlay,
  onAddCamera,
  onRefresh,
  onOpenDirectory,
  operatorName,
  operatorRole,
  operatorAvatarUrl,
  isAdmin,
  pageTitle = "Live View",
  children,
  onTimelineEventClick,
}: Props) {
  const pathname = usePathname();
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { online, offline } = useMemo(() => {
    let on = 0;
    let off = 0;
    for (const c of cameras) {
      const s = metrics.get(c.id)?.status;
      if (s === "live" || s === "paused") on += 1;
      else if (s === "error" || s === "idle" || s === "connecting") off += 1;
      else off += 1;
    }
    if (cameras.length === 0) return { online: 0, offline: 0 };
    return { online: on, offline: off };
  }, [cameras, metrics]);

  const initials = useMemo(() => {
    const p = operatorName.trim().split(/\s+/).filter(Boolean);
    if (p.length >= 2) return (p[0][0] + p[1][0]).toUpperCase();
    if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
    return "?";
  }, [operatorName]);

  const navItems = useMemo(
    () => [...TOP_NAV, ...(isAdmin ? ADMIN_NAV : []), ...MORE_NAV],
    [isAdmin],
  );

  return (
    <div className="flex h-screen min-h-0 w-full overflow-hidden bg-[#0A0C10] text-[#F0F2F5]">
      {/* Left sidebar 220px */}
      <aside
        className="flex w-[220px] shrink-0 flex-col border-r border-[rgba(255,255,255,0.08)] bg-[#080A0D]"
        aria-label="Surveillance navigation"
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[rgba(255,255,255,0.08)] px-4">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded bg-[#2979FF] text-xs font-bold text-white">
            SM
          </span>
          <span className="truncate text-sm font-semibold tracking-tight">
            Student Monitor
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[rgba(240,242,245,0.35)]">
            Navigation
          </p>
          <nav className="space-y-0.5">
            {navItems.map(({ href, label, icon: Icon }) => {
              const active =
                href !== "#" &&
                (pathname === href || pathname.startsWith(`${href}/`));
              return (
                <Link
                  key={`${href}-${label}`}
                  href={href}
                  className={cn(
                    "flex items-center gap-2.5 border-l-[3px] py-2 pl-3 pr-2 text-[13px] transition-colors",
                    active
                      ? "border-[#2979FF] bg-[rgba(41,121,255,0.12)] text-[#F0F2F5]"
                      : "border-transparent text-[rgba(240,242,245,0.55)] hover:bg-[rgba(255,255,255,0.04)] hover:text-[#F0F2F5]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 opacity-80" />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </nav>

          <p className="mt-5 px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[rgba(240,242,245,0.35)]">
            Cameras
          </p>
          <div className="flex items-center gap-2 border-b border-[rgba(255,255,255,0.08)] px-3 pb-3 text-[12px]">
            <CameraIcon className="h-4 w-4 shrink-0 text-[rgba(240,242,245,0.55)]" />
            <span>
              <span className="font-semibold text-[#00E676]">{online}</span>
              <span className="text-[rgba(240,242,245,0.35)]"> Online</span>
              <span className="mx-1.5 text-[rgba(240,242,245,0.35)]">/</span>
              <span className="font-semibold text-[#FFB300]">{offline}</span>
              <span className="text-[rgba(240,242,245,0.35)]"> Offline</span>
            </span>
          </div>

          <ul className="mt-2 max-h-[28vh] space-y-0.5 overflow-y-auto px-1">
            {cameras.map((c) => {
              const s = metrics.get(c.id)?.status;
              const dot =
                s === "live" || s === "paused"
                  ? "bg-[#00E676]"
                  : s === "error"
                    ? "bg-[#FF3B3B]"
                    : "bg-[#FFB300]";
              return (
                <li
                  key={c.id}
                  className="truncate px-2 py-1.5 text-[12px] text-[rgba(240,242,245,0.55)]"
                >
                  <span className={cn("mr-2 inline-block h-1.5 w-1.5 rounded-full", dot)} />
                  {c.name}
                </li>
              );
            })}
            {cameras.length === 0 && (
              <li className="px-2 py-2 text-[12px] text-[rgba(240,242,245,0.35)]">
                No cameras configured
              </li>
            )}
          </ul>
        </div>

        <div className="shrink-0 border-t border-[rgba(255,255,255,0.08)] p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[rgba(240,242,245,0.35)]">
            System alerts
          </p>
          <ul className="max-h-[22vh] space-y-2 overflow-y-auto">
            {systemAlerts.length === 0 ? (
              <li className="text-[12px] text-[rgba(240,242,245,0.35)]">
                No active alerts
              </li>
            ) : (
              systemAlerts.map((a) => (
                <li
                  key={a.id}
                  className={cn(
                    "rounded-sm px-2 py-2 text-[12px] animate-[sv-alert-slide-in_0.35s_ease-out_forwards]",
                    a.kind === "motion"
                      ? "border-l-[3px] border-l-[#FF3B3B] bg-[rgba(255,59,59,0.08)]"
                      : "border-l-[3px] border-l-[#FFB300] bg-[rgba(255,179,0,0.08)]",
                  )}
                >
                  <div className="font-medium text-[#F0F2F5]">{a.cameraName}</div>
                  <div
                    className={cn(
                      "mt-0.5",
                      a.kind === "motion" ? "text-[#FF3B3B]" : "text-[#FFB300]",
                    )}
                  >
                    {a.kind === "motion" ? "Motion" : "Temp"} — {a.message}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[rgba(240,242,245,0.35)]">
                    {formatClock(a.ts)}
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar 56px */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[rgba(255,255,255,0.08)] bg-[#080A0D] px-4">
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold tracking-tight">
              {pageTitle}
            </h1>
            <p className="font-mono text-[11px] text-[rgba(240,242,245,0.35)]">
              {formatClock(nowTs)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onToggleOverlay}
              className={cn(
                "hidden rounded border px-2.5 py-1.5 text-[12px] font-medium transition-colors sm:inline",
                showOverlay
                  ? "border-[rgba(255,255,255,0.15)] bg-[rgba(41,121,255,0.15)] text-[#2979FF]"
                  : "border-[rgba(255,255,255,0.08)] bg-transparent text-[rgba(240,242,245,0.55)] hover:border-[rgba(255,255,255,0.15)]",
              )}
            >
              AI overlay
            </button>
            {onOpenDirectory && (
              <button
                type="button"
                onClick={onOpenDirectory}
                className="rounded border border-[rgba(255,255,255,0.08)] px-2.5 py-1.5 text-[12px] font-medium text-[rgba(240,242,245,0.55)] hover:border-[rgba(255,255,255,0.15)]"
              >
                Directory
              </button>
            )}
            <button
              type="button"
              onClick={onAddCamera}
              className="rounded border border-[rgba(255,255,255,0.08)] bg-[rgba(41,121,255,0.2)] px-2.5 py-1.5 text-[12px] font-medium text-[#F0F2F5] hover:border-[rgba(255,255,255,0.15)]"
            >
              + Camera
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="rounded border border-[rgba(255,255,255,0.08)] px-2 py-1.5 text-[rgba(240,242,245,0.55)] hover:border-[rgba(255,255,255,0.15)]"
              title="Refresh"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <div className="flex rounded border border-[rgba(255,255,255,0.08)] p-0.5">
              <button
                type="button"
                title="Grid view"
                onClick={() => onViewModeChange("grid")}
                className={cn(
                  "rounded p-1.5 transition-all duration-200 ease-out",
                  viewMode === "grid"
                    ? "bg-[rgba(255,255,255,0.1)] text-[#2979FF]"
                    : "text-[rgba(240,242,245,0.55)] hover:text-[#F0F2F5]",
                )}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="List view"
                onClick={() => onViewModeChange("list")}
                className={cn(
                  "rounded p-1.5 transition-all duration-200 ease-out",
                  viewMode === "list"
                    ? "bg-[rgba(255,255,255,0.1)] text-[#2979FF]"
                    : "text-[rgba(240,242,245,0.55)] hover:text-[#F0F2F5]",
                )}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              className="rounded p-2 text-[rgba(240,242,245,0.55)] hover:bg-[rgba(255,255,255,0.06)]"
              title="Settings"
            >
              <Settings className="h-[18px] w-[18px]" />
            </button>
            <div className="ml-1 flex items-center gap-2 border-l border-[rgba(255,255,255,0.08)] pl-3">
              <div className="text-right">
                <div className="max-w-[120px] truncate text-[12px] font-medium text-[#F0F2F5]">
                  {operatorName}
                </div>
                {operatorRole && (
                  <div className="text-[10px] uppercase tracking-wide text-[rgba(240,242,245,0.35)]">
                    {operatorRole}
                  </div>
                )}
              </div>
              {operatorAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={operatorAvatarUrl}
                  alt=""
                  className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-[rgba(255,255,255,0.15)]"
                />
              ) : (
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#2979FF] text-[11px] font-bold text-white ring-1 ring-[rgba(255,255,255,0.15)]">
                  {initials}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Content row: main + timeline 200px */}
        <div className="flex min-h-0 flex-1">
          <main className="min-h-0 min-w-0 flex-1 overflow-auto bg-[#0A0C10] p-1.5">
            <div
              key={viewMode}
              className="min-h-full transition-all duration-200 ease-out"
            >
              {children}
            </div>
          </main>

          <aside
            className="flex w-[200px] shrink-0 flex-col border-l border-[rgba(255,255,255,0.08)] bg-[#0F1218]"
            aria-label="Activity timeline"
          >
            <div className="shrink-0 border-b border-[rgba(255,255,255,0.08)] px-2 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[rgba(240,242,245,0.35)]">
                Activity
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-[9px] font-medium">
                <span className="flex items-center gap-1 text-[rgba(240,242,245,0.55)]">
                  <span className="h-1.5 w-3 rounded-sm bg-[#FF3B3B]" /> Motion
                </span>
                <span className="flex items-center gap-1 text-[rgba(240,242,245,0.55)]">
                  <span className="h-1.5 w-3 rounded-sm bg-[#FFB300]" /> Temp
                </span>
                <span className="flex items-center gap-1 text-[rgba(240,242,245,0.55)]">
                  <span className="h-1.5 w-3 rounded-sm bg-[rgba(240,242,245,0.35)]" />{" "}
                  Normal
                </span>
                <span className="flex items-center gap-1 text-[rgba(240,242,245,0.55)]">
                  <span className="h-1.5 w-3 rounded-sm bg-[#FF7A59]" /> Person
                </span>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 py-2">
              {timelineEvents.length === 0 ? (
                <p className="py-4 text-center text-[12px] text-[rgba(240,242,245,0.35)]">
                  No events yet
                </p>
              ) : (
                timelineEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onTimelineEventClick?.(ev)}
                    className={cn(
                      "w-full rounded-sm border border-[rgba(255,255,255,0.08)] bg-[#0A0C10] p-2 text-left transition-colors hover:border-[rgba(255,255,255,0.15)]",
                      ev.userId && "cursor-pointer",
                    )}
                  >
                    <div
                      className={cn(
                        "mb-1.5 h-1.5 w-full rounded-[2px]",
                        TIMELINE_BAR[ev.type],
                      )}
                    />
                    <div className="flex gap-2">
                      <span
                        className={cn(
                          "mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full",
                          TIMELINE_DOT[ev.type],
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10px] text-[rgba(240,242,245,0.35)]">
                          {formatClock(ev.ts)}
                        </div>
                        <div className="text-[12px] leading-snug text-[#F0F2F5]">
                          {ev.label}
                        </div>
                        <div className="truncate text-[11px] text-[rgba(240,242,245,0.55)]">
                          {ev.cameraName}
                        </div>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
