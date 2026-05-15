"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Camera as CameraIcon,
  Clock,
  GraduationCap,
  HelpCircle,
  Plus,
  RefreshCcw,
  ScanFace,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import {
  pickActiveSlot,
  slotNeedsBrowserWebcam,
} from "@/lib/faceAttendanceSchedule";
import {
  fetchAllPaginated,
  formatScheduleTime,
  scheduledClassSubject,
  WEEKDAY_LABELS,
} from "@/lib/scheduling";
import type { ScheduledClass } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { deleteCamera, listCameras } from "@/lib/cameras";
import type { Camera, DetectedUserInfo } from "@/lib/types";
import { CameraTile } from "@/components/monitoring/CameraTile";
import type { CameraLiveMetrics } from "@/components/monitoring/CameraTile";
import { AddCameraModal } from "@/components/monitoring/AddCameraModal";
import { EditCameraModal } from "@/components/monitoring/EditCameraModal";
import { listUnknownIncidents, type UnknownIncident } from "@/lib/unknownIncidents";
import type {
  FrameAnalysis,
  TrackedUser,
  UnknownFace,
} from "@/components/monitoring/detectionTypes";
import { TeacherLiveClassRosterPanel } from "@/components/portal/TeacherLiveClassRosterPanel";
import { mergeUnknownFaceSlots } from "@/lib/monitoringUnknownSlots";
import { usePortalMonitoringFaceAttendanceTicks } from "@/hooks/usePortalMonitoringFaceAttendanceTicks";
type Tab = "students" | "teachers" | "unknown";

const DESIGNATION_LABEL: Record<string, string> = {
  lecturer: "Lecturer",
  asst_prof: "Assistant Professor",
  assoc_prof: "Associate Professor",
  professor: "Professor",
  hod: "Head of Department",
};

const STALE_AFTER_MS = 8000;

export default function MonitoringPage() {
  /** When server autotick is off, sends tick_camera during class so roster seconds update. */
  usePortalMonitoringFaceAttendanceTicks();

  const pathname = usePathname();
  const incidentsBase =
    pathname.startsWith("/admin") ? "/admin/monitoring" : "/portal/monitoring";
  const incidentsHref = `${incidentsBase}/incidents`;
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [tab, setTab] = useState<Tab>("students");
  const [tracked, setTracked] = useState<Map<number, TrackedUser>>(new Map());
  const [unknownSlotsByCamera, setUnknownSlotsByCamera] = useState<
    Map<number, UnknownFace[]>
  >(() => new Map());
  const [selected, setSelected] = useState<DetectedUserInfo | null>(null);
  const [, force] = useState(0);
  const [toRemove, setToRemove] = useState<Camera | null>(null);
  const [metrics, setMetrics] = useState<Map<number, CameraLiveMetrics>>(
    new Map(),
  );
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [pinnedCameraIds, setPinnedCameraIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [unknownReports, setUnknownReports] = useState<UnknownIncident[]>([]);
  const [unknownReportsLoading, setUnknownReportsLoading] = useState(false);

  const role = useAuthStore((s) => s.user?.role);
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const { data: scheduleClasses = [] } = useQuery({
    queryKey: ["scheduled-classes-all"],
    queryFn: () =>
      fetchAllPaginated<ScheduledClass>("/scheduling/scheduled-classes/"),
    enabled: role === "teacher",
    staleTime: 60_000,
  });

  const { data: faBackend } = useQuery({
    queryKey: ["face-lecture-backend-settings"],
    queryFn: async () => {
      const { data } = await api.get<{ slot_timezone?: string }>(
        "/attendance/face-lectures/backend-settings/",
      );
      return data;
    },
    enabled: role === "teacher",
    staleTime: 120_000,
  });

  const slotTz = faBackend?.slot_timezone ?? null;

  const activeSlot = useMemo(
    () => pickActiveSlot(scheduleClasses, clock, slotTz),
    [scheduleClasses, clock, slotTz],
  );

  const teacherPortalLiveMonitor =
    role === "teacher" && pathname.startsWith("/portal/monitoring");

  const canManageCameras = !teacherPortalLiveMonitor;
  const adminMonitoringChrome = role === "admin";

  const faceAttendanceCaptureFor = useCallback(
    (camId: number) =>
      Boolean(
        teacherPortalLiveMonitor &&
          activeSlot &&
          activeSlot.classroom_camera === camId &&
          slotNeedsBrowserWebcam(activeSlot),
      ),
    [teacherPortalLiveMonitor, activeSlot],
  );

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("sms_pinned_cameras");
      if (!raw) return;
      const arr = JSON.parse(raw) as unknown;
      if (Array.isArray(arr)) {
        const ids = arr.filter((x) => typeof x === "number") as number[];
        setPinnedCameraIds(new Set(ids));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "sms_pinned_cameras",
        JSON.stringify(Array.from(pinnedCameraIds)),
      );
    } catch {
      // ignore
    }
  }, [pinnedCameraIds]);

  useEffect(() => {
    if (!directoryOpen) return;
    if (tab !== "unknown") return;
    let cancelled = false;
    setUnknownReportsLoading(true);
    void listUnknownIncidents({ limit: 30 })
      .then((rows) => {
        if (!cancelled) setUnknownReports(rows);
      })
      .catch(() => {
        if (!cancelled) setUnknownReports([]);
      })
      .finally(() => {
        if (!cancelled) setUnknownReportsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [directoryOpen, tab]);

  const togglePinCamera = useCallback((cameraId: number) => {
    setPinnedCameraIds((prev) => {
      const next = new Set(prev);
      if (next.has(cameraId)) next.delete(cameraId);
      else next.add(cameraId);
      return next;
    });
  }, []);

  const orderedCameras = useMemo(() => {
    const list = [...cameras];
    list.sort((a, b) => {
      const ap = pinnedCameraIds.has(a.id) ? 1 : 0;
      const bp = pinnedCameraIds.has(b.id) ? 1 : 0;
      if (ap !== bp) return bp - ap; // pinned first
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [cameras, pinnedCameraIds]);

  /** Teachers on portal: only the scheduled class camera during the bell window. */
  const visibleOrderedCameras = useMemo(() => {
    if (!teacherPortalLiveMonitor) return orderedCameras;
    if (!activeSlot?.classroom_camera) return [];
    const cid = activeSlot.classroom_camera;
    return orderedCameras.filter((c) => c.id === cid);
  }, [teacherPortalLiveMonitor, orderedCameras, activeSlot]);

  const handleMetrics = useCallback((id: number, m: CameraLiveMetrics) => {
    setMetrics((prev) => {
      const cur = prev.get(id);
      // Avoid re-render loops: only update when something actually changed.
      if (
        cur &&
        cur.status === m.status &&
        cur.feedFps === m.feedFps &&
        cur.detFps === m.detFps &&
        cur.latencyMs === m.latencyMs &&
        cur.captureMs === m.captureMs &&
        cur.inferenceMs === m.inferenceMs &&
        cur.totalMs === m.totalMs &&
        cur.workerMaxHz === m.workerMaxHz
      ) {
        return prev;
      }
      const next = new Map(prev);
      next.set(id, m);
      return next;
    });
  }, []);

  const trackedRef = useRef(tracked);
  trackedRef.current = tracked;

  /* -------- load cameras -------- */
  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const list = await listCameras();
      setCameras(list);
    } catch {
      toast.error("Failed to load cameras.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /* -------- tick to age the "in-frame" badges -------- */
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      const next = new Map(trackedRef.current);
      let changed = false;
      for (const [k, v] of next) {
        const stale = now - v.last_seen > STALE_AFTER_MS;
        if (v.in_frame && stale) {
          v.in_frame = false;
          changed = true;
        }
      }
      if (changed) setTracked(next);
      else force((n) => n + 1); // re-render so "Xs ago" updates
    }, 1500);
    return () => window.clearInterval(id);
  }, []);

  /* -------- ingest analysis from any camera -------- */
  const ingest = useCallback((frame: FrameAnalysis) => {
    const now = Date.now();
    const next = new Map(trackedRef.current);
    for (const [, v] of next) v.in_frame = false;

    const unmatched: { faceIndex: number; x1: number }[] = [];
    for (let i = 0; i < frame.data.faces.length; i++) {
      const m = frame.data.matches[i];
      if (m?.user) {
        const u = m.user;
        const existing = next.get(u.id);
        if (existing) {
          existing.last_seen = now;
          existing.detection_count += 1;
          existing.current_score = m.score;
          existing.best_score = Math.max(existing.best_score, m.score);
          existing.in_frame = true;
          existing.info = u;
          existing.last_camera_id = frame.cameraId;
          existing.last_camera_name = frame.cameraName;
        } else {
          next.set(u.id, {
            info: u,
            last_seen: now,
            detection_count: 1,
            best_score: m.score,
            current_score: m.score,
            in_frame: true,
            last_camera_id: frame.cameraId,
            last_camera_name: frame.cameraName,
          });
        }
        /* Registered users: no timeline / alert entries — green overlay only in tile. */
      } else {
        const box = frame.data.faces[i];
        unmatched.push({ faceIndex: i, x1: box?.x1 ?? 0 });
      }
    }
    unmatched.sort((a, b) => a.x1 - b.x1);
    const unknownThisFrame: UnknownFace[] =
      frame.cameraId != null
        ? unmatched.map(({ faceIndex }, slotIndex) => ({
            id: `uk-${frame.cameraId}-${slotIndex}`,
            slot_index: slotIndex,
            last_seen: now,
            count: 1,
            preview: "",
            camera_id: frame.cameraId,
            camera_name: frame.cameraName,
          }))
        : unmatched.map(({ faceIndex }, slotIndex) => ({
            id: `uk-null-${slotIndex}-${now}-${faceIndex}`,
            slot_index: slotIndex,
            last_seen: now,
            count: 1,
            preview: "",
            camera_id: frame.cameraId,
            camera_name: frame.cameraName,
          }));

    setTracked(next);
    if (frame.cameraId != null) {
      setUnknownSlotsByCamera((prev) => {
        const nextMap = new Map(prev);
        const prevList = nextMap.get(frame.cameraId!) ?? [];
        const merged = mergeUnknownFaceSlots(prevList, unknownThisFrame, now);
        nextMap.set(frame.cameraId!, merged);
        return nextMap;
      });
    }
  }, []);

  /* -------- camera lifecycle -------- */
  const handleCreated = useCallback((cam: Camera) => {
    setCameras((prev) =>
      [...prev.filter((c) => c.id !== cam.id), cam].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
  }, []);

  const askRemoveCamera = useCallback((cam: Camera) => {
    setToRemove(cam);
  }, []);

  const confirmRemoveCamera = useCallback(async () => {
    if (!toRemove) return;
    const cam = toRemove;
    try {
      await deleteCamera(cam.id);
      setCameras((prev) => prev.filter((c) => c.id !== cam.id));
      setExpanded((ex) => (ex?.id === cam.id ? null : ex));
      setTracked((prev) => {
        const next = new Map(prev);
        for (const [, v] of next) {
          if (v.last_camera_id === cam.id) {
            v.last_camera_id = null;
            v.last_camera_name = null;
            v.in_frame = false;
          }
        }
        return next;
      });
      setUnknownSlotsByCamera((prev) => {
        const next = new Map(prev);
        next.delete(cam.id);
        return next;
      });
      toast.success("Camera removed.");
    } catch {
      toast.error("Failed to remove camera.");
    } finally {
      setToRemove(null);
    }
  }, [toRemove]);

  const [expanded, setExpanded] = useState<Camera | null>(null);
  const [editing, setEditing] = useState<Camera | null>(null);

  const expandedPeople = useMemo(() => {
    if (!expanded) return [];
    const now = Date.now();
    return Array.from(tracked.values())
      .filter((t) => t.last_camera_id === expanded.id)
      .sort((a, b) => {
        const al = a.in_frame && now - a.last_seen <= STALE_AFTER_MS ? 1 : 0;
        const bl = b.in_frame && now - b.last_seen <= STALE_AFTER_MS ? 1 : 0;
        if (al !== bl) return bl - al;
        return b.last_seen - a.last_seen;
      })
      .slice(0, 30);
  }, [expanded, tracked]);

  const expandedUnknowns = useMemo(() => {
    if (!expanded) return [];
    return (unknownSlotsByCamera.get(expanded.id) ?? [])
      .slice()
      .sort((a, b) => b.last_seen - a.last_seen)
      .slice(0, 20);
  }, [expanded, unknownSlotsByCamera]);

  const handleUpdated = useCallback((cam: Camera) => {
    setCameras((prev) =>
      prev
        .map((c) => (c.id === cam.id ? cam : c))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
    setExpanded((prev) => (prev && prev.id === cam.id ? cam : prev));
  }, []);

  /* -------- derived state -------- */
  const students = useMemo(
    () =>
      Array.from(tracked.values())
        .filter((t) => t.info.kind === "student")
        .sort((a, b) => b.last_seen - a.last_seen),
    [tracked],
  );
  const teachers = useMemo(
    () =>
      Array.from(tracked.values())
        .filter((t) => t.info.kind === "teacher")
        .sort((a, b) => b.last_seen - a.last_seen),
    [tracked],
  );

  const teacherSplitGridLayout =
    teacherPortalLiveMonitor && viewMode === "grid";

  /* -------- render -------- */
  return (
    <>
      <div className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">Live Monitor</h1>
            <p className="text-sm text-gray-500">
              {teacherPortalLiveMonitor
                ? "During a scheduled class, only your classroom camera for that slot appears here. Face attendance runs on the server for IP feeds."
                : "Real-time camera feeds with AI overlay and recognition."}
            </p>
            {teacherPortalLiveMonitor && activeSlot ? (
              <p className="mt-1 text-sm font-medium text-emerald-600 dark:text-emerald-400">
                Class in session: {scheduledClassSubject(activeSlot)} ·{" "}
                {WEEKDAY_LABELS[activeSlot.day_of_week]} ·{" "}
                {formatScheduleTime(activeSlot.start_time)}–
                {formatScheduleTime(activeSlot.end_time)}
              </p>
            ) : teacherPortalLiveMonitor ? (
              <p className="mt-1 text-sm text-slate-500">
                No class in session — your scheduled camera will appear automatically when the period
                starts.
              </p>
            ) : null}
            {teacherPortalLiveMonitor &&
            activeSlot &&
            slotNeedsBrowserWebcam(activeSlot) ? (
              <div className="mt-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs leading-relaxed text-cyan-950 dark:border-cyan-500/25 dark:bg-cyan-950/40 dark:text-cyan-50">
                <strong className="font-semibold">Face roster attendance:</strong> keep this page
                open during class. Browser or in-page feeds (no server-pull URL) are{" "}
                <strong className="font-semibold">snapshotted from this tile</strong> every few
                seconds and sent to the server. IP cameras can use the same flow or server autotick
                (MJPEG / snapshot / RTSP URL on the schedule).
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {adminMonitoringChrome ? (
              <>
                {/*<Link*/}
                {/*  href={incidentsHref}*/}
                {/*  className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"*/}
                {/*>*/}
                {/*  Unknown reports*/}
                {/*</Link>*/}
                <button
                  type="button"
                  onClick={() => setShowOverlay((s) => !s)}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"
                >
                  {showOverlay ? "Hide overlay" : "Show overlay"}
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryOpen(true)}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"
                >
                  Directory
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200 dark:hover:bg-gray-900"
              title="Refresh"
            >
              <RefreshCcw className="h-4 w-4" />
            </button>
            {canManageCameras ? (
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                <Plus className="mr-2 inline h-4 w-4" />
                Add camera
              </button>
            ) : null}
          </div>
        </div>

        <div
          className={`mt-4 flex items-center gap-2 ${
            adminMonitoringChrome ? "justify-between" : "justify-start"
          }`}
        >
          <div className="text-sm text-gray-500">
            {teacherPortalLiveMonitor
              ? `${visibleOrderedCameras.length} camera${
                  visibleOrderedCameras.length === 1 ? "" : "s"
                } for this slot`
              : `${cameras.length} camera${cameras.length === 1 ? "" : "s"}`}
          </div>
          {adminMonitoringChrome ? (
            <div className="flex rounded-lg border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-gray-950">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  viewMode === "grid"
                    ? "bg-gray-100 text-gray-900 dark:bg-gray-900 dark:text-gray-100"
                    : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-900"
                }`}
              >
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  viewMode === "list"
                    ? "bg-gray-100 text-gray-900 dark:bg-gray-900 dark:text-gray-100"
                    : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-900"
                }`}
              >
                List
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {loading ? (
        <SkeletonGrid viewMode={viewMode} />
      ) : teacherPortalLiveMonitor && !activeSlot ? (
        <TeacherMonitorWaitingForClass />
      ) : teacherPortalLiveMonitor && activeSlot && !activeSlot.classroom_camera ? (
        <TeacherMonitorNoCameraOnSchedule />
      ) : teacherPortalLiveMonitor &&
        activeSlot?.classroom_camera &&
        visibleOrderedCameras.length === 0 ? (
        <TeacherMonitorCameraMissing />
      ) : !teacherPortalLiveMonitor && cameras.length === 0 ? (
        <EmptyCameras onAdd={() => setShowAdd(true)} />
      ) : (
        <div
          className={
            viewMode === "list"
              ? "flex flex-col items-start gap-2"
              : teacherSplitGridLayout
                ? "flex w-full flex-col gap-4 xl:flex-row xl:items-start xl:gap-6"
                : "grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]"
          }
        >
          {(teacherPortalLiveMonitor ? visibleOrderedCameras : orderedCameras).map((cam, idx) => {
            const rosterHere =
              teacherPortalLiveMonitor &&
              activeSlot?.classroom_camera === cam.id &&
              !!activeSlot;

            return viewMode === "list" ? (
              <div
                key={cam.id}
                className="flex w-full max-w-[1400px] flex-col gap-2 lg:flex-row lg:items-start"
              >
                <CameraTile
                  camera={cam}
                  showOverlay={showOverlay}
                  onMetrics={handleMetrics}
                  onAnalysis={ingest}
                  onRemove={canManageCameras ? askRemoveCamera : undefined}
                  onExpand={(c) => setExpanded(c)}
                  onEdit={canManageCameras ? (c) => setEditing(c) : undefined}
                  surveillance
                  tileIndex={idx}
                  viewMode={viewMode}
                  pinned={pinnedCameraIds.has(cam.id)}
                  faceAttendanceCapture={faceAttendanceCaptureFor(cam.id)}
                />

                {rosterHere && activeSlot ? (
                  <TeacherLiveClassRosterPanel
                    activeSlot={activeSlot}
                    classCameraId={activeSlot.classroom_camera!}
                    slotTimezone={slotTz}
                    clock={clock}
                    tracked={tracked}
                    unknownSlots={
                      unknownSlotsByCamera.get(activeSlot.classroom_camera!) ?? []
                    }
                  />
                ) : !teacherPortalLiveMonitor ? (
                  <aside className="w-full rounded-lg border border-gray-200 bg-white p-4 text-sm dark:border-gray-800 dark:bg-gray-950 lg:max-w-[360px]">
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
                      Camera details
                    </div>
                    <dl className="mt-3 space-y-2 text-[12px]">
                      <DetailRow label="Location" value={cam.location || "—"} />
                      <DetailRow label="Source" value={cam.source_type.toUpperCase()} />
                      <DetailRow label="Active" value={cam.is_active ? "Yes" : "No"} />
                      <DetailRow
                        label="AI enabled"
                        value={cam.detection_enabled ? "Yes" : "No"}
                      />
                      <DetailRow label="URL" value={cam.url || "—"} mono />
                    </dl>
                  </aside>
                ) : null}
              </div>
            ) : teacherSplitGridLayout && rosterHere && activeSlot ? (
              <div
                key={cam.id}
                className="flex min-w-0 w-full flex-col gap-4 xl:flex-row xl:items-start"
              >
                <div className="min-w-0 flex-1">
                  <CameraTile
                    camera={cam}
                    showOverlay={showOverlay}
                    onMetrics={handleMetrics}
                    onAnalysis={ingest}
                    onRemove={canManageCameras ? askRemoveCamera : undefined}
                    onExpand={(c) => setExpanded(c)}
                    onEdit={canManageCameras ? (c) => setEditing(c) : undefined}
                    surveillance
                    tileIndex={idx}
                    viewMode={viewMode}
                    pinned={pinnedCameraIds.has(cam.id)}
                    faceAttendanceCapture={faceAttendanceCaptureFor(cam.id)}
                  />
                </div>
                <TeacherLiveClassRosterPanel
                  activeSlot={activeSlot}
                  classCameraId={activeSlot.classroom_camera!}
                  slotTimezone={slotTz}
                  clock={clock}
                  tracked={tracked}
                  unknownSlots={
                    unknownSlotsByCamera.get(activeSlot.classroom_camera!) ?? []
                  }
                />
              </div>
            ) : (
              <CameraTile
                key={cam.id}
                camera={cam}
                showOverlay={showOverlay}
                onMetrics={handleMetrics}
                onAnalysis={ingest}
                onRemove={canManageCameras ? askRemoveCamera : undefined}
                onExpand={(c) => setExpanded(c)}
                onEdit={canManageCameras ? (c) => setEditing(c) : undefined}
                surveillance
                tileIndex={idx}
                viewMode={viewMode}
                pinned={pinnedCameraIds.has(cam.id)}
                faceAttendanceCapture={faceAttendanceCaptureFor(cam.id)}
              />
            );
          })}
        </div>
      )}

    {directoryOpen && (
      <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true">
        <div
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={() => setDirectoryOpen(false)}
        />
        <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-[rgba(255,255,255,0.08)] bg-[#161B24] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.08)] px-4 py-3">
            <h2 className="text-[13px] font-semibold text-[#F0F2F5]">Directory</h2>
            <button
              type="button"
              onClick={() => setDirectoryOpen(false)}
              className="rounded p-2 text-[rgba(240,242,245,0.55)] hover:bg-[rgba(255,255,255,0.06)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="border-b border-[rgba(255,255,255,0.08)] p-2">
            <div className="flex gap-1 rounded-lg bg-[#0F1218] p-1">
              <TabButton
                active={tab === "students"}
                onClick={() => setTab("students")}
                icon={<GraduationCap className="h-3.5 w-3.5" />}
                label="Students"
                count={students.length}
              />
              <TabButton
                active={tab === "teachers"}
                onClick={() => setTab("teachers")}
                icon={<UserIcon className="h-3.5 w-3.5" />}
                label="Teachers"
                count={teachers.length}
              />
              <TabButton
                active={tab === "unknown"}
                onClick={() => setTab("unknown")}
                icon={<HelpCircle className="h-3.5 w-3.5" />}
                label="Unknown"
                count={unknownReports.length}
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {tab === "students" &&
              (students.length === 0 ? (
                <Empty
                  icon={<GraduationCap className="h-9 w-9" />}
                  text="No students recognised yet across any camera."
                />
              ) : (
                <ul className="space-y-2">
                  {students.map((t) => (
                    <TrackedRow
                      key={t.info.id}
                      t={t}
                      onClick={() => {
                        setSelected(t.info);
                        setDirectoryOpen(false);
                      }}
                    />
                  ))}
                </ul>
              ))}
            {tab === "teachers" &&
              (teachers.length === 0 ? (
                <Empty
                  icon={<UserIcon className="h-9 w-9" />}
                  text="No teachers recognised yet."
                />
              ) : (
                <ul className="space-y-2">
                  {teachers.map((t) => (
                    <TrackedRow
                      key={t.info.id}
                      t={t}
                      onClick={() => {
                        setSelected(t.info);
                        setDirectoryOpen(false);
                      }}
                    />
                  ))}
                </ul>
              ))}
            {tab === "unknown" &&
              (unknownReportsLoading ? (
                <div className="rounded-[4px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218] p-4 text-[12px] text-[rgba(240,242,245,0.55)]">
                  Loading unknown reports…
                </div>
              ) : unknownReports.length === 0 ? (
                <Empty
                  icon={<HelpCircle className="h-9 w-9" />}
                  text="No unknown reports yet."
                />
              ) : (
                <ul className="space-y-2">
                  {unknownReports.slice(0, 30).map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center gap-3 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218] px-3 py-2 text-[12px]"
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[6px] bg-[#0A0C10] ring-1 ring-[rgba(255,255,255,0.08)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {r.annotated_snapshot || r.snapshot ? (
                          <img
                            src={r.annotated_snapshot || r.snapshot || ""}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-[10px] text-[rgba(240,242,245,0.35)]">
                            —
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-[#F0F2F5]">
                          Unknown report #{r.id}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[rgba(240,242,245,0.55)]">
                          Camera {r.camera ?? "—"} · Faces {r.faces_count} · Bodies{" "}
                          {r.bodies_count}
                        </div>
                      </div>
                      <Link
                        href={incidentsHref}
                        className="shrink-0 rounded-[6px] border border-[rgba(255,255,255,0.10)] bg-[rgba(255,255,255,0.04)] px-2.5 py-1.5 text-[11px] font-semibold text-[rgba(240,242,245,0.75)] hover:bg-[rgba(255,255,255,0.06)]"
                      >
                        View
                      </Link>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </aside>
      </div>
    )}

      {/* Modals */}
      {showAdd && (
        <AddCameraModal
          open={showAdd}
          onClose={() => setShowAdd(false)}
          onCreated={handleCreated}
        />
      )}

      {editing && (
        <EditCameraModal
          open={!!editing}
          camera={editing}
          onClose={() => setEditing(null)}
          onUpdated={handleUpdated}
        />
      )}

      {selected && (
        <DetailsDrawer
          info={selected}
          live={tracked.get(selected.id)}
          onClose={() => setSelected(null)}
        />
      )}

      {expanded && (
        <ExpandedView
          camera={expanded}
          showOverlay={showOverlay}
          onAnalysis={ingest}
          onClose={() => setExpanded(null)}
          onRemove={canManageCameras ? askRemoveCamera : undefined}
          onEdit={canManageCameras ? (c) => setEditing(c) : undefined}
          pinned={pinnedCameraIds.has(expanded.id)}
          onTogglePin={() => togglePinCamera(expanded.id)}
          people={expandedPeople}
          unknownFaces={expandedUnknowns}
          faceAttendanceCapture={faceAttendanceCaptureFor(expanded.id)}
        />
      )}

      <ConfirmDialog
        open={!!toRemove}
        onClose={() => setToRemove(null)}
        onConfirm={confirmRemoveCamera}
        danger
        title={toRemove ? `Remove “${toRemove.name}”?` : "Remove camera?"}
        description={
          toRemove
            ? "This disconnects the feed and removes all saved settings for this camera. You can add it again later with Add camera."
            : undefined
        }
        confirmLabel="Remove"
        cancelLabel="Cancel"
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-components                                                     */
/* ------------------------------------------------------------------ */

function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-[4px] px-1.5 py-2 text-[11px] font-semibold transition-all sm:flex-row sm:justify-center sm:gap-1.5 sm:px-2 sm:text-xs ${
        active
          ? "border border-[rgba(255,255,255,0.15)] bg-[rgba(41,121,255,0.15)] text-[#2979FF]"
          : "text-[rgba(240,242,245,0.55)] hover:bg-[rgba(255,255,255,0.04)] hover:text-[#F0F2F5]"
      }`}
    >
      <span className="flex items-center gap-1">
        {icon}
        <span className="hidden min-[380px]:inline">{label}</span>
      </span>
      <span
        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
          active
            ? "bg-[#2979FF] text-white"
            : "bg-[rgba(255,255,255,0.06)] text-[rgba(240,242,245,0.55)]"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

function Empty({
  icon,
  text,
}: {
  icon: React.ReactNode;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[4px] border border-dashed border-[rgba(255,255,255,0.08)] bg-[#0F1218] py-14 text-center">
      <div className="mb-3 rounded-[4px] bg-[rgba(255,255,255,0.06)] p-4 text-[rgba(240,242,245,0.35)]">
        {icon}
      </div>
      <p className="max-w-[260px] px-4 text-[12px] leading-relaxed text-[rgba(240,242,245,0.55)]">
        {text}
      </p>
    </div>
  );
}

function TeacherMonitorWaitingForClass() {
  return (
    <div className="grid min-h-[40vh] place-items-center rounded-lg border border-dashed border-slate-600/50 bg-slate-950/40 px-6 py-16 text-center">
      <div>
        <Clock className="mx-auto h-12 w-12 text-slate-500" />
        <h3 className="mt-4 text-lg font-semibold text-slate-100">No class in session</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
          When your next scheduled period starts, this page will switch to your classroom camera
          automatically. You can set which Live Monitor camera to use on{" "}
          <Link href="/portal/classes" className="font-medium text-cyan-400 hover:underline">
            Schedule
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

function TeacherMonitorNoCameraOnSchedule() {
  return (
    <div className="grid min-h-[40vh] place-items-center rounded-lg border border-amber-500/30 bg-amber-500/5 px-6 py-16 text-center">
      <div>
        <CameraIcon className="mx-auto h-12 w-12 text-amber-400/80" />
        <h3 className="mt-4 text-lg font-semibold text-amber-50">No classroom camera on this class</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-amber-100/70">
          Edit your weekly class on{" "}
          <Link href="/portal/classes" className="font-medium text-amber-300 underline">
            Schedule
          </Link>{" "}
          and choose the Live Monitor camera for face attendance.
        </p>
      </div>
    </div>
  );
}

function TeacherMonitorCameraMissing() {
  return (
    <div className="grid min-h-[40vh] place-items-center rounded-lg border border-rose-500/25 bg-rose-950/20 px-6 py-16 text-center">
      <div>
        <AlertTriangle className="mx-auto h-12 w-12 text-rose-400" />
        <h3 className="mt-4 text-lg font-semibold text-rose-100">Camera not found</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-rose-200/80">
          This class points to a camera that no longer exists or was renamed. Ask an admin to fix the
          Live Monitor camera list or update your schedule.
        </p>
      </div>
    </div>
  );
}

function EmptyCameras({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="grid min-h-[40vh] place-items-center overflow-hidden rounded-[4px] border-2 border-dashed border-[rgba(255,255,255,0.08)] bg-[#0F1218] py-20 text-center sm:py-28">
      <div className="max-w-md px-6">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[4px] bg-[#2979FF] text-white">
          <CameraIcon className="h-10 w-10 opacity-95" />
        </div>
        <h3 className="mt-6 text-[15px] font-semibold text-[#F0F2F5]">
          No cameras configured
        </h3>
        <p className="mt-2 text-[12px] leading-relaxed text-[rgba(240,242,245,0.55)]">
          Connect a laptop webcam, IP Webcam on a phone, or an RTSP stream.
        </p>
        <button
          type="button"
          onClick={onAdd}
          className="mt-8 inline-flex items-center gap-2 rounded-[4px] border border-[rgba(255,255,255,0.08)] bg-[#2979FF] px-5 py-2.5 text-[12px] font-semibold text-white hover:bg-[#1c6fff]"
        >
          <Plus className="h-4 w-4" /> Add camera
        </button>
      </div>
    </div>
  );
}

function SkeletonGrid({ viewMode }: { viewMode: "grid" | "list" }) {
  return (
    <div
      className={
        viewMode === "list"
          ? "flex flex-col gap-1.5"
          : "grid gap-[6px] [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]"
      }
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="aspect-video animate-pulse rounded-[4px] bg-gradient-to-br from-[#1A1F28] to-[#0F1218]"
        />
      ))}
    </div>
  );
}

function TrackedRow({
  t,
  onClick,
}: {
  t: TrackedUser;
  onClick: () => void;
}) {
  const secondsAgo = Math.round((Date.now() - t.last_seen) / 1000);
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`group flex w-full items-center gap-3 rounded-[4px] border p-3 text-left transition-all hover:border-[rgba(41,121,255,0.5)] ${
          t.in_frame
            ? "border-[rgba(0,230,118,0.45)] bg-[rgba(0,230,118,0.08)]"
            : "border-[rgba(255,255,255,0.08)] bg-[#0F1218]"
        }`}
      >
        <span
          className={`hidden h-10 w-1 shrink-0 rounded-full sm:block ${
            t.in_frame ? "bg-[#00E676]" : "bg-[rgba(240,242,245,0.2)]"
          }`}
        />
        <Avatar info={t.info} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[13px] font-medium text-[#F0F2F5]">
              {t.info.display_name}
            </span>
            {t.in_frame && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(0,0,0,0.7)] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#00E676]">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[#00E676]"
                  style={{
                    animation: "sv-live-dot-pulse 1.5s ease-in-out infinite",
                  }}
                />
                Live
              </span>
            )}
          </div>
          <div className="truncate font-mono text-[11px] text-[rgba(240,242,245,0.35)]">
            {t.info.identifier}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[rgba(240,242,245,0.55)]">
            <span>{(t.current_score * 100).toFixed(0)}% match</span>
            <span className="text-[rgba(240,242,245,0.2)]">·</span>
            <span className="inline-flex items-center gap-0.5">
              <Clock className="h-3 w-3 shrink-0" />
              {secondsAgo < 2 ? "just now" : `${secondsAgo}s ago`}
            </span>
            {t.last_camera_name && (
              <>
                <span className="text-[rgba(240,242,245,0.2)]">·</span>
                <span className="inline-flex min-w-0 items-center gap-0.5">
                  <CameraIcon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{t.last_camera_name}</span>
                </span>
              </>
            )}
          </div>
        </div>
      </button>
    </li>
  );
}

function Avatar({ info }: { info: DetectedUserInfo }) {
  if (info.avatar) {
    return (
      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-slate-200 ring-2 ring-white shadow-md dark:bg-slate-700 dark:ring-slate-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={info.avatar}
          alt={info.display_name}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }
  const initials = info.display_name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full font-semibold text-white shadow-md ring-2 ring-white dark:ring-slate-800 ${
        info.kind === "teacher"
          ? "bg-gradient-to-br from-purple-500 to-pink-500"
          : "bg-gradient-to-br from-brand-500 to-brand-700"
      }`}
    >
      {initials || <UserIcon className="h-6 w-6" />}
    </div>
  );
}

function ExpandedView({
  camera,
  showOverlay,
  onAnalysis,
  onClose,
  onRemove,
  onEdit,
  pinned,
  onTogglePin,
  people,
  unknownFaces,
  faceAttendanceCapture,
}: {
  camera: Camera;
  showOverlay: boolean;
  onAnalysis: (frame: FrameAnalysis) => void;
  onClose: () => void;
  onRemove?: (camera: Camera) => void;
  onEdit?: (camera: Camera) => void;
  pinned: boolean;
  onTogglePin: () => void;
  people: TrackedUser[];
  unknownFaces: UnknownFace[];
  faceAttendanceCapture?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-40">
      <div
        className="absolute inset-0 bg-[#0A0C10]/55 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div className="absolute left-1/2 top-1/2 w-[min(1040px,calc(100%-28px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[8px] border border-[rgba(255,255,255,0.10)] bg-[#161B24] shadow-2xl">
        <div className="flex max-h-[min(82vh,780px)] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[rgba(255,255,255,0.08)] px-5 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-[16px] font-semibold tracking-tight text-white uppercase">
              {camera.name}
            </h3>
            <p className="truncate text-[12px] text-white/55">
              {camera.location || "No location set"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePin}
              className={`inline-flex items-center gap-2 rounded-[4px] border px-3 py-2 text-[12px] font-semibold transition-colors ${
                pinned
                  ? "border-[rgba(41,121,255,0.5)] bg-[rgba(41,121,255,0.15)] text-[#2979FF]"
                  : "border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.04)] text-[rgba(240,242,245,0.75)] hover:bg-[rgba(255,255,255,0.06)]"
              }`}
            >
              {pinned ? "Pinned" : "Pin to top"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-full p-2.5 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Close expanded view"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-[#0A0C10] p-4 sm:p-5">
          <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
            <CameraTile
              camera={camera}
              showOverlay={showOverlay}
              onAnalysis={onAnalysis}
              onRemove={onRemove}
              onExpand={() => onClose()}
              onEdit={
                onEdit
                  ? (c) => {
                      onEdit(c);
                      onClose();
                    }
                  : undefined
              }
              surveillance
              tileIndex={0}
              faceAttendanceCapture={faceAttendanceCapture}
            />

            <aside className="h-fit space-y-3">
              <div className="rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218] p-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[rgba(240,242,245,0.35)]">
                  Camera details
                </div>
                <dl className="mt-3 space-y-2 text-[12px]">
                  <DetailRow label="Name" value={camera.name} />
                  <DetailRow label="Location" value={camera.location || "—"} />
                  <DetailRow label="Source" value={camera.source_type.toUpperCase()} />
                  <DetailRow label="URL" value={camera.url || "—"} mono />
                  <DetailRow label="Username" value={camera.username || "—"} mono />
                  <DetailRow label="Active" value={camera.is_active ? "Yes" : "No"} />
                  <DetailRow
                    label="AI enabled"
                    value={camera.detection_enabled ? "Yes" : "No"}
                  />
                </dl>
              </div>

              <div className="rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[rgba(240,242,245,0.35)]">
                    Detected people
                  </div>
                  <div className="rounded-full bg-[rgba(255,255,255,0.06)] px-2 py-0.5 text-[11px] font-semibold text-[rgba(240,242,245,0.6)]">
                    {people.length}
                  </div>
                </div>

                {people.length === 0 ? (
                  <div className="mt-3 rounded-[6px] border border-dashed border-[rgba(255,255,255,0.10)] bg-[#0A0C10] px-3 py-6 text-center text-[12px] text-[rgba(240,242,245,0.55)]">
                    No recognised users yet for this camera.
                  </div>
                ) : (
                  <ul className="mt-3 max-h-[300px] space-y-2 overflow-auto pr-1">
                    {people.map((t) => {
                      const secondsAgo = Math.round((Date.now() - t.last_seen) / 1000);
                      return (
                        <li
                          key={t.info.id}
                          className="flex items-center justify-between gap-3 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0A0C10] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[12px] font-semibold text-[#F0F2F5]">
                              {t.info.display_name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[rgba(240,242,245,0.55)]">
                              <span className="rounded-full bg-[rgba(255,255,255,0.06)] px-2 py-0.5 font-semibold uppercase tracking-wide text-[10px]">
                                {t.info.kind}
                              </span>
                              <span>{(t.current_score * 100).toFixed(0)}% match</span>
                              <span className="text-[rgba(240,242,245,0.25)]">·</span>
                              <span>{secondsAgo < 2 ? "just now" : `${secondsAgo}s ago`}</span>
                            </div>
                          </div>
                          {t.in_frame && (
                            <span className="shrink-0 rounded-full bg-[rgba(0,230,118,0.14)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#00E676]">
                              LIVE
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {unknownFaces.length > 0 && (
                  <div className="mt-3 rounded-[6px] border border-[rgba(255,179,0,0.25)] bg-[rgba(255,179,0,0.06)] px-3 py-2 text-[12px] text-[rgba(240,242,245,0.7)]">
                    Unknown faces:{" "}
                    <span className="font-semibold text-[#FFB300]">
                      {unknownFaces.length}
                    </span>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-[rgba(240,242,245,0.55)]">{label}</dt>
      <dd
        className={`max-w-[65%] text-right text-[#F0F2F5] ${
          mono ? "font-mono text-[11px]" : ""
        } break-words`}
      >
        {value}
      </dd>
    </div>
  );
}

function DetailsDrawer({
  info,
  live,
  onClose,
}: {
  info: DetectedUserInfo;
  live: TrackedUser | undefined;
  onClose: () => void;
}) {
  const secondsAgo = live ? Math.round((Date.now() - live.last_seen) / 1000) : null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-[#0A0C10]/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-[rgba(255,255,255,0.08)] bg-[#161B24] shadow-2xl">
        <div className="relative overflow-hidden border-b border-[rgba(255,255,255,0.08)] bg-[#0F1218] px-6 pb-8 pt-6">
          <div className="pointer-events-none absolute left-0 top-0 h-full w-1 bg-[#2979FF]" />
          <div className="relative flex items-start justify-between gap-3 pl-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[rgba(240,242,245,0.35)]">
                {info.kind === "teacher" ? "Teacher" : "Student"}
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-[#F0F2F5]">
                {info.display_name}
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-[rgba(240,242,245,0.35)]">
                {info.identifier}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-[4px] bg-[rgba(255,255,255,0.06)] p-2 text-[rgba(240,242,245,0.55)] hover:bg-[rgba(255,255,255,0.1)] hover:text-[#F0F2F5]"
              aria-label="Close profile"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative mt-6 flex items-center gap-4 pl-2">
            <div className="scale-110">
              <Avatar info={info} />
            </div>
            <p className="text-[12px] text-[rgba(240,242,245,0.55)]">
              {info.kind === "teacher"
                ? DESIGNATION_LABEL[info.designation ?? ""] ?? "Teacher"
                : info.role}
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-[#161B24] px-6 pb-8 pt-4">
          {live && (
            <div className="mb-6 rounded-[4px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218] p-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#2979FF]">
                Live detection
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-2xl font-bold text-[#F0F2F5]">
                    {(live.current_score * 100).toFixed(0)}%
                  </div>
                  <div className="text-[10px] font-semibold uppercase text-[rgba(240,242,245,0.35)]">
                    match
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-[#F0F2F5]">
                    {live.detection_count}
                  </div>
                  <div className="text-[10px] font-semibold uppercase text-[rgba(240,242,245,0.35)]">
                    frames
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-bold">
                    {live.in_frame ? (
                      <span className="text-[#00E676]">LIVE</span>
                    ) : (
                      <span className="text-[rgba(240,242,245,0.55)]">
                        {secondsAgo}s
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-semibold uppercase text-[rgba(240,242,245,0.35)]">
                    {live.in_frame ? "in view" : "ago"}
                  </div>
                </div>
              </div>
              {live.last_camera_name && (
                <div className="mt-3 text-center text-[12px] text-[rgba(240,242,245,0.55)]">
                  Last seen on{" "}
                  <span className="font-medium text-[#F0F2F5]">
                    {live.last_camera_name}
                  </span>
                </div>
              )}
            </div>
          )}

          <Section title="Contact">
            <InfoRow label="Email" value={info.email} mono />
            <InfoRow label="Phone" value={info.phone || "—"} />
            <InfoRow label="Address" value={info.address || "—"} />
          </Section>

          {info.kind === "student" && (
            <Section title="Academic">
              <InfoRow label="Department" value={info.department || "—"} />
              <InfoRow label="Program" value={info.program || "—"} />
              <InfoRow
                label="Batch"
                value={info.batch_year ? `${info.season} ${info.batch_year}` : "—"}
              />
              <InfoRow
                label="Semester"
                value={info.semester ? String(info.semester) : "—"}
              />
            </Section>
          )}

          {info.kind === "student" &&
            (info.guardian_name || info.guardian_phone) && (
              <Section title="Guardian">
                <InfoRow label="Name" value={info.guardian_name || "—"} />
                <InfoRow label="Phone" value={info.guardian_phone || "—"} />
              </Section>
            )}

          {info.kind === "teacher" && (
            <Section title="Faculty">
              <InfoRow label="Department" value={info.department || "—"} />
              <InfoRow
                label="Designation"
                value={DESIGNATION_LABEL[info.designation ?? ""] ?? "—"}
              />
              <InfoRow label="Qualification" value={info.qualification || "—"} />
              <InfoRow label="Specialization" value={info.specialization || "—"} />
            </Section>
          )}

          <div className="mt-8 flex items-center justify-center gap-2 rounded-[4px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218] py-3 text-[12px] text-[rgba(240,242,245,0.35)]">
            <ScanFace className="h-4 w-4 shrink-0 text-[#2979FF]" />
            Face recognition enabled
          </div>
        </div>
      </aside>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-6">
      <h4 className="mb-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[rgba(240,242,245,0.35)]">
        {title}
      </h4>
      <dl className="divide-y divide-[rgba(255,255,255,0.08)] overflow-hidden rounded-[4px] border border-[rgba(255,255,255,0.08)] bg-[#0F1218]">
        {children}
      </dl>
    </section>
  );
}

function InfoRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-2.5 text-[12px]">
      <dt className="text-[rgba(240,242,245,0.55)]">{label}</dt>
      <dd
        className={`text-right text-[#F0F2F5] ${mono ? "font-mono text-[11px]" : ""} max-w-[60%] break-words`}
      >
        {value}
      </dd>
    </div>
  );
}
