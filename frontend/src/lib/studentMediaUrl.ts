import { API_BASE_URL } from "@/lib/api";

/** Turn Django `/media/...` or absolute URLs into a browser-usable image src. */
export function resolveStudentMediaUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const u = url.trim();
  if (!u) return null;
  if (u.startsWith("http://") || u.startsWith("https://")) return u;
  const base = API_BASE_URL.replace(/\/$/, "");
  return u.startsWith("/") ? `${base}${u}` : `${base}/${u}`;
}
