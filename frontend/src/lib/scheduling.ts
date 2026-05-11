import { api } from "@/lib/api";
import type { Paginated, ScheduledClass, Section } from "@/lib/types";

export const WEEKDAY_LABELS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export async function fetchAllPaginated<T>(basePath: string): Promise<T[]> {
  const results: T[] = [];
  let page = 1;
  const [pathOnly, queryStr] = basePath.split("?");
  const base = pathOnly.endsWith("/") ? pathOnly : `${pathOnly}/`;
  for (;;) {
    const qs = new URLSearchParams(queryStr ?? "");
    qs.set("page", String(page));
    const { data } = await api.get<Paginated<T>>(`${base}?${qs.toString()}`);
    results.push(...data.results);
    if (!data.next) break;
    page += 1;
    if (page > 100) break;
  }
  return results;
}

export async function fetchSectionsByCohort(filters: {
  department: string;
  program: string;
  batch_year: number;
  season: string;
  semester: number;
}): Promise<Section[]> {
  const results: Section[] = [];
  let page = 1;
  const params = new URLSearchParams({
    department: filters.department,
    program: filters.program,
    batch_year: String(filters.batch_year),
    season: filters.season,
    semester: String(filters.semester),
  });
  for (;;) {
    params.set("page", String(page));
    const { data } = await api.get<Paginated<Section>>(
      `/scheduling/sections/?${params.toString()}`,
    );
    results.push(...data.results);
    if (!data.next) break;
    page += 1;
    if (page > 100) break;
  }
  return results;
}

export function formatScheduleTime(iso: string): string {
  if (!iso) return "";
  return iso.slice(0, 5);
}

export function scheduledClassSubject(row: ScheduledClass): string {
  if (row.course_detail) {
    return `${row.course_detail.code} — ${row.course_detail.name}`;
  }
  return row.title?.trim() ? row.title : "Class";
}

/** Pretty 12h time for HH:mm from `<input type="time" />` */
export function formatTime12h(hhmm: string): string {
  if (!hhmm || hhmm.length < 4) return "";
  const [hs, ms] = hhmm.slice(0, 5).split(":");
  const h = Number(hs);
  const m = Number(ms);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  const d = new Date(2000, 0, 1, h, m, 0, 0);
  return d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}
