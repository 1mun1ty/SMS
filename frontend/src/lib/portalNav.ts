/** Teacher portal live monitor (single camera during bell window). */
export const TEACHER_LIVE_MONITOR_PATH = "/portal/monitoring";

export function normalizePortalPath(pathname: string | null): string {
  if (!pathname) return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function isTeacherLiveMonitorPath(pathname: string | null): boolean {
  const p = normalizePortalPath(pathname);
  return (
    p === TEACHER_LIVE_MONITOR_PATH ||
    p.startsWith(`${TEACHER_LIVE_MONITOR_PATH}/`)
  );
}
