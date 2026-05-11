import type { Camera, ScheduledClass } from "@/lib/types";

/** Django Weekday: Monday=0 … Sunday=6. JS: Sunday=0 … Saturday=6. */
export function djangoWeekdayFromJs(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/** `en-US` short weekday → Django weekday (matches backend ScheduledClass.Weekday). */
const SHORT_WEEKDAY_TO_DJANGO: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

/**
 * Wall-clock parts for bell-window matching.
 * When `ianaTimeZone` is set (same as server `TIME_ZONE` / `FACE_LECTURE_SLOT_TIMEZONE`),
 * active slots match the face-lecture autotick daemon; otherwise the browser's local clock is used.
 */
export function slotClockForBellMatching(
  now: Date,
  ianaTimeZone?: string | null,
): { djangoWeekday: number; minutes: number } {
  const tz = ianaTimeZone?.trim();
  if (!tz) {
    return {
      djangoWeekday: djangoWeekdayFromJs(now),
      minutes:
        now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60,
    };
  }
  try {
    const f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    const parts = f.formatToParts(now);
    const get = (ty: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === ty)?.value ?? "";
    const wd =
      SHORT_WEEKDAY_TO_DJANGO[get("weekday")] ?? djangoWeekdayFromJs(now);
    const hour = parseInt(get("hour"), 10);
    const minute = parseInt(get("minute"), 10);
    const second = parseInt(get("second"), 10);
    const minutes =
      (Number.isFinite(hour) ? hour : 0) * 60 +
      (Number.isFinite(minute) ? minute : 0) +
      (Number.isFinite(second) ? second : 0) / 60;
    return { djangoWeekday: wd, minutes };
  } catch {
    return {
      djangoWeekday: djangoWeekdayFromJs(now),
      minutes:
        now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60,
    };
  }
}

export function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Calendar date in an IANA zone (`YYYY-MM-DD`), for `session_date` aligned with the server daemon. */
export function dateStrInTimeZone(d: Date, ianaTimeZone?: string | null): string {
  const tz = ianaTimeZone?.trim();
  if (!tz) return localDateStr(d);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return localDateStr(d);
  }
}

export function timeToMinutes(iso: string): number {
  const parts = iso.split(":");
  const hh = parseInt(parts[0] ?? "0", 10);
  const mm = parseInt(parts[1] ?? "0", 10);
  const ss = parseInt(parts[2] ?? "0", 10);
  return hh * 60 + mm + ss / 60;
}

/**
 * True if ``now`` falls on this weekly slot.
 * Pass `slotTimeZone` from `/attendance/face-lectures/backend-settings/` `slot_timezone`
 * so this matches the server's face autotick.
 */
export function isSlotActive(
  c: Pick<ScheduledClass, "day_of_week" | "start_time" | "end_time">,
  now: Date,
  slotTimeZone?: string | null,
): boolean {
  const { djangoWeekday, minutes: cur } = slotClockForBellMatching(
    now,
    slotTimeZone,
  );
  if (djangoWeekday !== c.day_of_week) return false;
  const st = timeToMinutes(c.start_time);
  const en = timeToMinutes(c.end_time);
  if (en >= st) return cur >= st && cur <= en;
  return cur >= st || cur <= en;
}

export function pickActiveSlot(
  classes: ScheduledClass[],
  now: Date,
  slotTimeZone?: string | null,
): ScheduledClass | null {
  const matches = classes.filter((c) => isSlotActive(c, now, slotTimeZone));
  if (matches.length === 0) return null;
  return [...matches].sort(
    (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time),
  )[0];
}

/**
 * True while the weekly bell window for this session is still “open” today
 * (same rules as server face daemon).
 */
export function isFaceLectureBellWindowActive(
  summary: {
    day_of_week?: number;
    start_time: string;
    end_time: string;
  },
  now: Date,
  slotTimeZone?: string | null,
): boolean {
  if (summary.day_of_week === undefined || summary.day_of_week === null) {
    return true;
  }
  const pad = (hm: string) =>
    hm.split(":").length >= 3 ? hm : `${hm}:00`;
  return isSlotActive(
    {
      day_of_week: summary.day_of_week,
      start_time: pad(summary.start_time),
      end_time: pad(summary.end_time),
    },
    now,
    slotTimeZone,
  );
}

/** Backend can pull pixels (same path as Live Monitor analyze-frame). */
export function cameraSupportsServerPull(cam: Camera): boolean {
  const t = cam.server_transport;
  if (t === "mjpeg" || t === "snapshot" || t === "rtsp") return true;
  if (t === null) return false;
  return cam.source_type !== "webcam";
}

/**
 * True only when the laptop/browser must capture video — no server-pull URL / transport.
 */
export function slotNeedsBrowserWebcam(slot: ScheduledClass): boolean {
  const cam = slot.classroom_camera_detail;
  if (!cam) return true;
  return !cameraSupportsServerPull(cam);
}

/**
 * Same rule as finalize in backend `face_lecture.py`: effective duration is capped by the
 * planned slot, floored at 60s, and uses a smart wall clock when the API provides it
 * (first tick anchor + idle_seconds_excluded).
 */
export function faceLectureProgressTowardPresent(args: {
  recognizedSeconds: number;
  sessionStartedAt: string;
  /** When set (first successful tick), progress uses time since this instant instead of `started_at`. */
  attendanceEligibleStartedAt?: string | null;
  /** Subtracted from wall time since anchor (long gaps without ticks). */
  idleSecondsExcluded?: number | null;
  plannedDurationSeconds: number;
  thresholdRatio: number;
  nowMs: number;
}): {
  effectiveSeconds: number;
  requiredSeconds: number;
  pctTowardPresent: number;
  meetsPresent: boolean;
} {
  const anchorMs = args.attendanceEligibleStartedAt
    ? Date.parse(args.attendanceEligibleStartedAt)
    : Date.parse(args.sessionStartedAt);
  const idle = Math.max(0, args.idleSecondsExcluded ?? 0);
  let elapsedWall = Math.max(1, (args.nowMs - anchorMs) / 1000);
  const trim = Math.min(idle, Math.max(0, elapsedWall - 0.001));
  elapsedWall = Math.max(1, elapsedWall - trim);
  const effective = Math.min(
    args.plannedDurationSeconds,
    Math.max(60, elapsedWall),
  );
  const requiredSeconds = args.thresholdRatio * effective;
  const pctTowardPresent =
    requiredSeconds > 0
      ? Math.min(100, (args.recognizedSeconds / requiredSeconds) * 100)
      : 0;
  return {
    effectiveSeconds: effective,
    requiredSeconds,
    pctTowardPresent,
    meetsPresent: args.recognizedSeconds >= requiredSeconds - 1e-6,
  };
}
