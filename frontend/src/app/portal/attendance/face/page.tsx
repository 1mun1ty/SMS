"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ScanFace } from "lucide-react";
import { api } from "@/lib/api";
import type {
  FaceLectureSessionDetail,
  Paginated,
  ScheduledClass,
} from "@/lib/types";
import {
  WEEKDAY_LABELS,
  fetchAllPaginated,
  formatScheduleTime,
  scheduledClassSubject,
} from "@/lib/scheduling";
import {
  cameraSupportsServerPull,
  dateStrInTimeZone,
  pickActiveSlot,
  slotNeedsBrowserWebcam,
} from "@/lib/faceAttendanceSchedule";
import { TEACHER_LIVE_MONITOR_PATH } from "@/lib/portalNav";
import { useAuthStore } from "@/store/auth";

const TICK_MS = 4000;

interface FaceTickPayload {
  matched_student_ids: number[];
  delta_seconds: number;
  faces_seen: number;
  frame_width?: number;
  frame_height?: number;
  detection?: {
    faces: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      confidence: number;
    }>;
    matches: Array<
      | null
      | {
          user_id: number;
          score: number;
          user: { display_name?: string; identifier?: string | null } | null;
        }
    >;
    bodies: unknown[];
  };
}

function classLabel(c: ScheduledClass): string {
  return `${WEEKDAY_LABELS[c.day_of_week]} · ${formatScheduleTime(c.start_time)}–${formatScheduleTime(c.end_time)} · ${scheduledClassSubject(c)}`;
}

async function captureVideoJpeg(
  video: HTMLVideoElement,
): Promise<Blob | null> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82);
  });
}

function slotUsesServerPull(slot: ScheduledClass | null): boolean {
  const cam = slot?.classroom_camera_detail;
  return Boolean(cam && cameraSupportsServerPull(cam));
}

function TeacherFaceAttendanceRedirect() {
  const router = useRouter();
  useEffect(() => {
    void router.replace(TEACHER_LIVE_MONITOR_PATH);
  }, [router]);
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <p className="text-sm text-slate-400">
        Face attendance for teachers runs from <strong className="text-slate-200">Live Monitor</strong>{" "}
        during class.
      </p>
      <Link
        href={TEACHER_LIVE_MONITOR_PATH}
        className="text-sm font-medium text-cyan-400 underline hover:text-cyan-300"
      >
        Open Live Monitor
      </Link>
    </div>
  );
}

function StudentFaceRedirect() {
  const router = useRouter();
  useEffect(() => {
    void router.replace("/portal");
  }, [router]);
  return null;
}

/** Admin-only debug console for face ticks; teachers use Live Monitor. */
function FaceAttendanceStaffConsole() {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);

  const [clock, setClock] = useState(() => new Date());
  const [activeId, setActiveId] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [lastTick, setLastTick] = useState<FaceTickPayload | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastTickRef = useRef<number>(0);
  const activeIdRef = useRef<number | null>(null);
  const activeSlotRef = useRef<ScheduledClass | null>(null);
  const finalizingRef = useRef(false);
  /** After manual finalize during the slot, skip auto-start until the slot ends. */
  const blockedSlotIdRef = useRef<number | null>(null);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const { data: classes = [] } = useQuery({
    queryKey: ["scheduled-classes-all"],
    queryFn: () =>
      fetchAllPaginated<ScheduledClass>("/scheduling/scheduled-classes/"),
    enabled: role === "admin",
  });

  const { data: faBackend } = useQuery({
    queryKey: ["face-lecture-backend-settings"],
    queryFn: async () => {
      const { data } = await api.get<{
        backend_camera_ticks: boolean;
        live_monitor_client_ticks?: boolean;
        backend_tick_interval_seconds?: number;
        slot_timezone?: string;
      }>("/attendance/face-lectures/backend-settings/");
      return data;
    },
    enabled: role === "admin",
    staleTime: 120_000,
  });

  const slotTz = faBackend?.slot_timezone ?? null;

  const activeSlot = useMemo(
    () => pickActiveSlot(classes, clock, slotTz),
    [classes, clock, slotTz],
  );

  /** True only when the autotick daemon actually runs (see `apps.attendance.apps`). */
  const faceDaemonRuns =
    faBackend?.backend_camera_ticks !== false &&
    faBackend?.live_monitor_client_ticks !== true;
  const serverTicksOnBackend =
    faceDaemonRuns && slotUsesServerPull(activeSlot);

  useEffect(() => {
    activeSlotRef.current = activeSlot;
  }, [activeSlot]);

  useEffect(() => {
    setLastTick(null);
  }, [activeSlot?.id]);

  const sessionDateStr = dateStrInTimeZone(clock, slotTz);

  const { data: activeSession } = useQuery({
    queryKey: ["face-lecture-session", activeId],
    queryFn: async () => {
      const { data } = await api.get<FaceLectureSessionDetail>(
        `/attendance/face-lectures/${activeId}/`,
      );
      return data;
    },
    enabled: role === "admin" && activeId !== null,
    refetchInterval: running ? TICK_MS : false,
  });

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        const vids = list.filter((d) => d.kind === "videoinput");
        setDevices(vids);
        setDeviceId((prev) => prev || vids[0]?.deviceId || "");
      })
      .catch(() => {});
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
        audio: false,
      });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play();
      }
    } catch {
      toast.error("Could not open browser webcam.");
    }
  }, [deviceId, stopCamera]);

  const needsBrowserCamera = Boolean(activeSlot && slotNeedsBrowserWebcam(activeSlot));

  useEffect(() => {
    if (!running || !needsBrowserCamera || !activeSlot) {
      stopCamera();
      return;
    }
    void startCamera();
    return () => {
      stopCamera();
    };
  }, [running, needsBrowserCamera, activeSlot?.id, startCamera, stopCamera]);

  /** Create or resume active session when entering the class window. */
  useEffect(() => {
    if (!activeSlot) {
      blockedSlotIdRef.current = null;
      return;
    }
    if (role !== "admin") return;
    if (blockedSlotIdRef.current === activeSlot.id) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await api.get<Paginated<FaceLectureSessionDetail>>(
          "/attendance/face-lectures/",
          {
            params: {
              scheduled_class: activeSlot.id,
              session_date: sessionDateStr,
              status: "active",
            },
          },
        );
        let id = data.results[0]?.id;
        if (!id) {
          try {
            const { data: created } = await api.post<FaceLectureSessionDetail>(
              "/attendance/face-lectures/",
              {
                scheduled_class: activeSlot.id,
                session_date: sessionDateStr,
              },
            );
            id = created.id;
          } catch {
            const { data: again } =
              await api.get<Paginated<FaceLectureSessionDetail>>(
                "/attendance/face-lectures/",
                {
                  params: {
                    scheduled_class: activeSlot.id,
                    session_date: sessionDateStr,
                    status: "active",
                  },
                },
              );
            id = again.results[0]?.id;
          }
        }
        if (!cancelled && id) {
          setActiveId(id);
          setRunning(true);
        }
      } catch (e: unknown) {
        const ax = e as { response?: { data?: unknown } };
        toast.error(JSON.stringify(ax.response?.data ?? e).slice(0, 200));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [role, activeSlot?.id, sessionDateStr, slotTz]);

  /** Refresh session stats while the backend daemon ticks the classroom camera. */
  useEffect(() => {
    if (!running || !activeId || !serverTicksOnBackend) return;
    const id = window.setInterval(() => {
      void qc.invalidateQueries({
        queryKey: ["face-lecture-session", activeIdRef.current],
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [running, activeId, serverTicksOnBackend, qc]);

  /** Tick loop while class is in session window (browser path only). */
  useEffect(() => {
    if (!running || !activeId || !activeSlot) return;
    if (serverTicksOnBackend) return;

    lastTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      void (async () => {
        const sid = activeIdRef.current;
        const slot = activeSlotRef.current;
        if (!sid || !slot) return;

        const now = performance.now();
        const delta = Math.min(
          120,
          Math.max(0.5, (now - lastTickRef.current) / 1000),
        );
        lastTickRef.current = now;

        try {
          if (slotUsesServerPull(slot)) {
            const { data } = await api.post<FaceTickPayload>(
              `/attendance/face-lectures/${sid}/tick_camera/`,
              {
                delta_seconds: delta,
              },
            );
            setLastTick(data);
          } else {
            const video = videoRef.current;
            if (!video) return;
            const blob = await captureVideoJpeg(video);
            if (!blob) return;
            const fd = new FormData();
            fd.append("image", blob, "frame.jpg");
            fd.append("delta_seconds", String(delta));
            fd.append("manual_credit_student_ids", "[]");
            const { data } = await api.post<FaceTickPayload>(
              `/attendance/face-lectures/${sid}/tick/`,
              fd,
            );
            setLastTick(data);
          }
          await qc.invalidateQueries({
            queryKey: ["face-lecture-session", sid],
          });
        } catch (err: unknown) {
          const ax = err as { response?: { data?: unknown; status?: number } };
          if (ax.response?.status === 503) {
            toast.error(
              "Camera or ML unavailable — check backend logs and requirements-ml.txt.",
            );
            return;
          }
          toast.error(JSON.stringify(ax.response?.data ?? err).slice(0, 160));
        }
      })();
    }, TICK_MS);

    return () => clearInterval(timer);
  }, [running, activeId, activeSlot?.id, qc, serverTicksOnBackend, getManualCreditStudentIds]);

  /** Finalize when the bell window ends (local time). */
  useEffect(() => {
    if (!running || activeSlot || !activeId || finalizingRef.current) return;
    finalizingRef.current = true;
    const sid = activeId;
    void (async () => {
      try {
        await api.post(`/attendance/face-lectures/${sid}/finalize/`);
        toast.success("Class time ended — attendance finalized; students notified.");
        setRunning(false);
        await qc.invalidateQueries({ queryKey: ["face-lecture-session", sid] });
        await qc.invalidateQueries({ queryKey: ["face-lectures-history"] });
      } catch (e: unknown) {
        toast.error(JSON.stringify((e as { response?: { data?: unknown } }).response?.data ?? e));
      } finally {
        finalizingRef.current = false;
      }
    })();
  }, [running, activeSlot, activeId, qc]);

  const finalizeEarly = useCallback(async () => {
    if (!activeId) return;
    if (activeSlot) blockedSlotIdRef.current = activeSlot.id;
    try {
      const { data } = await api.post<FaceLectureSessionDetail>(
        `/attendance/face-lectures/${activeId}/finalize/`,
      );
      setRunning(false);
      setActiveId(data.id);
      toast.success("Finalized early — students notified.");
      await qc.invalidateQueries({ queryKey: ["face-lecture-session", data.id] });
      await qc.invalidateQueries({ queryKey: ["face-lectures-history"] });
    } catch (e: unknown) {
      blockedSlotIdRef.current = null;
      toast.error(JSON.stringify((e as { response?: { data?: unknown } }).response?.data ?? e));
    }
  }, [activeId, activeSlot, qc]);

  const { data: history = [] } = useQuery({
    queryKey: ["face-lectures-history"],
    queryFn: () =>
      fetchAllPaginated<FaceLectureSessionDetail>("/attendance/face-lectures/"),
    enabled: role === "admin",
  });

  const reportSession = activeSession;

  return (
    <div className="max-w-5xl">
      <Link
        href="/portal/attendance"
        className="inline-flex items-center gap-2 text-sm text-brand-700 hover:underline dark:text-brand-300"
      >
        <ArrowLeft className="h-4 w-4" />
        Attendance (sessions)
      </Link>

      <div className="mt-4 flex items-start gap-3">
        <ScanFace className="mt-1 h-8 w-8 text-cyan-400" />
        <div>
          <h1 className="text-2xl font-bold text-white">Face lecture attendance (admin)</h1>
          <p className="mt-1 text-sm text-slate-400">
            <strong className="text-slate-200">Teachers</strong> use{" "}
            <Link href={TEACHER_LIVE_MONITOR_PATH} className="text-cyan-400 underline hover:text-cyan-300">
              Live Monitor
            </Link>{" "}
            only — this page is for testing ticks and reports with an admin login. Same rules: ~65%
            of slot time for present; finalize when the bell ends.
          </p>
        </div>
      </div>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="text-sm font-semibold text-white">Status</h2>
          <p className="text-sm text-slate-300">
            <span className="text-slate-500">Now:</span>{" "}
            {clock.toLocaleString(undefined, {
              weekday: "short",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </p>
          {activeSlot ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
              <p className="font-semibold text-emerald-50">Class in session</p>
              <p className="mt-1">{classLabel(activeSlot)}</p>
              <p className="mt-2 text-xs text-emerald-200/90">
                Camera:{" "}
                {activeSlot.classroom_camera_detail
                  ? (() => {
                      const c = activeSlot.classroom_camera_detail!;
                      const eff = c.server_transport;
                      const kind =
                        eff && c.source_type === "webcam"
                          ? `${c.source_type} · server: ${eff}`
                          : (eff ?? c.source_type);
                      return `${c.name} (${kind})`;
                    })()
                  : "— not set on schedule —"}
              </p>
              <p className="mt-1 text-xs text-emerald-200/90">
                {slotUsesServerPull(activeSlot)
                  ? serverTicksOnBackend
                    ? "Backend autotick daemon is sampling this camera (no browser ticks needed)."
                    : "This tab posts tick_camera / tick to the server — keep it or Live Monitor open during class."
                  : "Browser webcam capture (keep this tab focused)."}
              </p>
              {running && activeId ? (
                <button
                  type="button"
                  className="btn-secondary mt-3 text-xs"
                  onClick={() => void finalizeEarly()}
                >
                  End class early &amp; finalize
                </button>
              ) : null}
            </div>
          ) : (
            <div className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-sm text-slate-400">
              <p className="font-medium text-slate-200">Waiting for a scheduled slot</p>
              <p className="mt-1">
                No class matches <strong>today</strong> and the current clock time. Your upcoming
                slots:
              </p>
              <ul className="mt-2 max-h-40 list-inside list-disc overflow-y-auto text-xs">
                {classes.slice(0, 8).map((c) => (
                  <li key={c.id}>{classLabel(c)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="card space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Live detection{" "}
            {needsBrowserCamera && running
              ? "(browser camera)"
              : activeSlot && slotUsesServerPull(activeSlot) && running
                ? "(server camera)"
                : ""}
          </h2>
          {needsBrowserCamera ? (
            <div>
              <label className="label" htmlFor="fa-device">
                Device
              </label>
              <select
                id="fa-device"
                className="input"
                disabled={running && needsBrowserCamera}
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
              >
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${d.deviceId.slice(0, 8)}…`}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No browser camera step — this class uses the Live Monitor feed on the server
              (MJPEG / snapshot / RTSP, including HTTP URLs saved on a &quot;webcam&quot; row).
            </p>
          )}
          {(() => {
            const fw = lastTick?.frame_width ?? 0;
            const fh = lastTick?.frame_height ?? 0;
            const faces = lastTick?.detection?.faces ?? [];
            const matches = lastTick?.detection?.matches ?? [];
            const hasDims = fw > 0 && fh > 0;
            const showSvg = running && hasDims && faces.length > 0;
            return (
              <div
                className="relative w-full overflow-hidden rounded-lg bg-black ring-1 ring-white/10"
                style={{
                  aspectRatio: hasDims ? `${fw} / ${fh}` : "16 / 9",
                }}
              >
                {needsBrowserCamera && running ? (
                  <video
                    ref={videoRef}
                    className="absolute inset-0 h-full w-full object-fill"
                    playsInline
                    muted
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black px-4 text-center text-xs text-slate-500">
                    <span>
                      {activeSlot && slotUsesServerPull(activeSlot) && running
                        ? serverTicksOnBackend
                          ? "Backend daemon is analyzing the feed — this tab only refreshes stats."
                          : "This tab is driving server ticks — overlays update after each tick."
                        : "Webcam video appears here when this class uses a browser camera."}
                    </span>
                    {running && lastTick != null ? (
                      <span className="text-slate-400">
                        Last tick: {lastTick.faces_seen} face(s) ·{" "}
                        {lastTick.matched_student_ids.length} roster match(es)
                      </span>
                    ) : null}
                  </div>
                )}
                {showSvg ? (
                  <svg
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    viewBox={`0 0 ${fw} ${fh}`}
                    preserveAspectRatio="none"
                  >
                    {faces.map((f, i) => {
                      const m = matches[i];
                      const rosterHit = m != null && m.score >= 0.32;
                      const strokeW = Math.max(2, fw / 400);
                      const label =
                        m?.user?.display_name ??
                        (m ? `user ${m.user_id}` : "unknown");
                      return (
                        <g key={`${f.x1}-${f.y1}-${i}`}>
                          <rect
                            x={f.x1}
                            y={f.y1}
                            width={f.x2 - f.x1}
                            height={f.y2 - f.y1}
                            fill="none"
                            stroke={rosterHit ? "#34d399" : "#22d3ee"}
                            strokeWidth={strokeW}
                          />
                          <text
                            x={f.x1 + strokeW}
                            y={Math.max(strokeW * 5, f.y1 - strokeW * 2)}
                            fill={rosterHit ? "#a7f3d0" : "#cffafe"}
                            fontSize={Math.max(11, fw / 85)}
                            fontFamily="system-ui, sans-serif"
                          >
                            {label}
                            {m?.score != null
                              ? ` ${(m.score * 100).toFixed(0)}%`
                              : ""}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                ) : null}
              </div>
            );
          })()}
          <p className="text-xs text-slate-500">
            Cyan boxes are unmatched roster faces; green is a gallery match (server threshold).
            Server-pull feeds (MJPEG / snapshot / RTSP or HTTP/RTSP URL on the camera) never use the
            device picker above. Keep this tab focused only for a true laptop webcam with no URL.
          </p>
        </div>
      </section>

      {reportSession ? (
        <section className="mt-10 card overflow-hidden p-0">
          <div className="border-b border-white/[0.06] px-6 py-4">
            <h2 className="text-lg font-semibold text-white">Live report</h2>
            <p className="text-sm text-slate-400">
              {reportSession.summary.weekday} · {reportSession.summary.subject} · Section{" "}
              {reportSession.summary.section_label} · Room {reportSession.summary.room_code} ·{" "}
              {reportSession.summary.start_time}–{reportSession.summary.end_time}
              {reportSession.summary.classroom_camera_name ? (
                <>
                  {" "}
                  · Cam {reportSession.summary.classroom_camera_name}
                  {reportSession.summary.classroom_camera_source
                    ? ` (${reportSession.summary.classroom_camera_source})`
                    : ""}
                </>
              ) : null}
              {" · "}
              <span
                className={
                  reportSession.status === "active"
                    ? "text-amber-300"
                    : "text-emerald-400"
                }
              >
                {reportSession.status}
              </span>
            </p>
          </div>
          <table className="min-w-full divide-y divide-white/[0.06] text-sm">
            <thead className="bg-white/[0.04]">
              <tr className="text-left text-xs font-semibold uppercase text-slate-500">
                <th className="px-6 py-3">Roll</th>
                <th className="px-6 py-3">Name</th>
                <th className="px-6 py-3">Recognized (s)</th>
                <th className="px-6 py-3">Ratio</th>
                <th className="px-6 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {[...reportSession.presences]
                .sort((a, b) => a.roll_number.localeCompare(b.roll_number))
                .map((p) => (
                  <tr key={p.id}>
                    <td className="px-6 py-3 font-mono text-xs">{p.roll_number}</td>
                    <td className="px-6 py-3 text-slate-200">{p.full_name}</td>
                    <td className="px-6 py-3">{p.recognized_seconds.toFixed(0)}</td>
                    <td className="px-6 py-3">
                      {p.finalized_ratio != null
                        ? `${(p.finalized_ratio * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-6 py-3">
                      {p.finalized_present === null ? (
                        <span className="text-slate-500">In progress</span>
                      ) : p.finalized_present ? (
                        <span className="text-emerald-400">Present</span>
                      ) : (
                        <span className="text-rose-400">Absent</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="mt-10 card overflow-hidden p-0">
        <div className="border-b border-white/[0.06] px-6 py-4">
          <h2 className="text-lg font-semibold text-white">Recent face sessions</h2>
        </div>
        <table className="min-w-full divide-y divide-white/[0.06] text-sm">
          <thead className="bg-white/[0.04]">
            <tr className="text-left text-xs font-semibold uppercase text-slate-500">
              <th className="px-6 py-3">ID</th>
              <th className="px-6 py-3">Date</th>
              <th className="px-6 py-3">Subject</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {history.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                  No face lecture sessions yet.
                </td>
              </tr>
            ) : (
              history.slice(0, 15).map((h) => (
                <tr key={h.id}>
                  <td className="px-6 py-3 font-mono text-xs">{h.id}</td>
                  <td className="px-6 py-3">{h.session_date}</td>
                  <td className="px-6 py-3 text-slate-200">{h.summary.subject}</td>
                  <td className="px-6 py-3">{h.status}</td>
                  <td className="px-6 py-3">
                    <button
                      type="button"
                      className="text-xs font-medium text-cyan-400 hover:underline"
                      onClick={() => {
                        setRunning(false);
                        setActiveId(h.id);
                      }}
                    >
                      Open report
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export default function FaceAttendancePage() {
  const role = useAuthStore((s) => s.user?.role);
  if (role === "teacher") return <TeacherFaceAttendanceRedirect />;
  if (role === "student") return <StudentFaceRedirect />;
  return <FaceAttendanceStaffConsole />;
}
