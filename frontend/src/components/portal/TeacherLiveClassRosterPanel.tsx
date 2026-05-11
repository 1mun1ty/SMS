"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, HelpCircle, Search, UserRound } from "lucide-react";
import { api } from "@/lib/api";
import {
  dateStrInTimeZone,
  faceLectureProgressTowardPresent,
} from "@/lib/faceAttendanceSchedule";
import {
  fetchAllPaginated,
  scheduledClassSubject,
} from "@/lib/scheduling";
import type {
  FaceLectureSessionDetail,
  RosterRow,
  ScheduledClass,
  StudentTagSearchRow,
} from "@/lib/types";
import type { TrackedUser, UnknownFace } from "@/components/monitoring/detectionTypes";
import {
  UNKNOWN_SLOT_UI_MS,
} from "@/lib/monitoringUnknownSlots";
import { resolveStudentMediaUrl } from "@/lib/studentMediaUrl";
import { useManualTagCredit } from "@/components/portal/ManualTagCreditContext";

/** Recognition freshness on the class camera (separate from unknown-slot UI hold). */
const TRACK_STALE_MS = 8000;

export type ManualCoverKind =
  | "unknown_face"
  | "mask"
  | "hijab"
  | "burkha"
  | "other_cover";

export interface ManualUnknownSlotTag {
  unknown_slot_id: string;
  student_id: number;
  roll_number: string;
  display_name: string;
  cover_kind: ManualCoverKind;
  tagged_at: number;
  /** False when teacher picked a student from another section via search. */
  in_class_roster: boolean;
  section_label: string | null;
  /** From tag search — shown next to unknown crop for quick verification. */
  student_photo_url?: string | null;
}

const COVER_OPTIONS: { value: ManualCoverKind; label: string }[] = [
  { value: "unknown_face", label: "Unknown face" },
  { value: "mask", label: "Mask" },
  { value: "hijab", label: "Hijab" },
  { value: "burkha", label: "Burkha / niqab" },
  { value: "other_cover", label: "Other covering" },
];

function storageKeyV2(scheduledClassId: number, sessionDate: string): string {
  return `sms-class-manual-tags-v2-${scheduledClassId}-${sessionDate}`;
}

function storageKeyV1(scheduledClassId: number, sessionDate: string): string {
  return `sms-class-manual-tags-v1-${scheduledClassId}-${sessionDate}`;
}

function migrateV1Tags(raw: string): ManualUnknownSlotTag[] | null {
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return null;
    return arr.map((t) => {
      const row = t as ManualUnknownSlotTag & { in_class_roster?: boolean };
      return {
        unknown_slot_id: row.unknown_slot_id,
        student_id: row.student_id,
        roll_number: row.roll_number,
        display_name: row.display_name,
        cover_kind: row.cover_kind,
        tagged_at: row.tagged_at,
        in_class_roster: row.in_class_roster ?? true,
        section_label: row.section_label ?? null,
        student_photo_url: row.student_photo_url ?? null,
      };
    });
  } catch {
    return null;
  }
}

function loadTags(
  scheduledClassId: number,
  sessionDate: string,
): Map<string, ManualUnknownSlotTag> {
  try {
    const k2 = storageKeyV2(scheduledClassId, sessionDate);
    let raw = sessionStorage.getItem(k2);
    if (!raw) {
      const k1 = storageKeyV1(scheduledClassId, sessionDate);
      raw = sessionStorage.getItem(k1);
      if (raw) {
        const migrated = migrateV1Tags(raw);
        if (migrated?.length) {
          sessionStorage.setItem(k2, JSON.stringify(migrated));
        }
      }
    }
    if (!raw) return new Map();
    const arr = JSON.parse(raw) as ManualUnknownSlotTag[];
    if (!Array.isArray(arr)) return new Map();
    return new Map(
      arr.map((t) => {
        const tag: ManualUnknownSlotTag = {
          ...t,
          student_photo_url: t.student_photo_url ?? null,
        };
        return [tag.unknown_slot_id, tag];
      }),
    );
  } catch {
    return new Map();
  }
}

function saveTags(
  scheduledClassId: number,
  sessionDate: string,
  map: Map<string, ManualUnknownSlotTag>,
) {
  try {
    sessionStorage.setItem(
      storageKeyV2(scheduledClassId, sessionDate),
      JSON.stringify(Array.from(map.values())),
    );
  } catch {
    /* ignore */
  }
}

function StudentSearchAvatar({
  photoUrl,
  label,
  sizeClass = "h-9 w-9",
}: {
  photoUrl: string | null | undefined;
  label: string;
  sizeClass?: string;
}) {
  const src = resolveStudentMediaUrl(photoUrl ?? null);
  if (src) {
    return (
      <span
        className={`relative ${sizeClass} shrink-0 overflow-hidden rounded-md bg-black/40 ring-1 ring-white/10`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="h-full w-full object-cover" />
      </span>
    );
  }
  const initials = label
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className={`grid ${sizeClass} shrink-0 place-items-center rounded-md bg-cyan-950/80 text-[10px] font-semibold text-cyan-100 ring-1 ring-white/10`}
    >
      {initials || "?"}
    </span>
  );
}

function rosterFullName(r: RosterRow): string {
  return `${r.first_name} ${r.last_name}`.trim();
}

function searchRowName(r: StudentTagSearchRow): string {
  return `${r.first_name} ${r.last_name}`.trim();
}

type Presence =
  | "in_frame"
  | "seen_recently"
  | "manual_obscured"
  | "manual_tag_pending"
  | "not_seen";

function latestTagForStudent(
  manualBySlot: Map<string, ManualUnknownSlotTag>,
  studentPk: number,
): ManualUnknownSlotTag | null {
  let best: ManualUnknownSlotTag | null = null;
  for (const tag of manualBySlot.values()) {
    if (tag.student_id !== studentPk) continue;
    if (!best || tag.tagged_at > best.tagged_at) best = tag;
  }
  return best;
}

function presenceForStudent(
  roll: string,
  studentPk: number,
  tracked: Map<number, TrackedUser>,
  classCameraId: number,
  unknownSlots: UnknownFace[],
  manualBySlot: Map<string, ManualUnknownSlotTag>,
  now: number,
): Presence {
  const rollL = roll.trim().toLowerCase();
  const freshUnknownIds = new Set(
    unknownSlots
      .filter((u) => now - u.last_seen <= UNKNOWN_SLOT_UI_MS)
      .map((u) => u.id),
  );

  for (const [, t] of tracked) {
    if (t.info.kind !== "student") continue;
    const rid = (t.info.identifier ?? "").trim().toLowerCase();
    if (rid !== rollL) continue;
    if (t.last_camera_id !== classCameraId) continue;
    const fresh = now - t.last_seen <= TRACK_STALE_MS;
    if (!fresh) continue;
    if (t.in_frame) return "in_frame";
    return "seen_recently";
  }

  const tag = latestTagForStudent(manualBySlot, studentPk);
  if (tag) {
    if (freshUnknownIds.has(tag.unknown_slot_id)) return "manual_obscured";
    return "manual_tag_pending";
  }

  return "not_seen";
}

function presenceLabel(p: Presence): { text: string; className: string } {
  switch (p) {
    case "in_frame":
      return {
        text: "In frame",
        className: "text-emerald-400 font-medium",
      };
    case "seen_recently":
      return {
        text: "Seen recently",
        className: "text-amber-300/90",
      };
    case "manual_obscured":
      return {
        text: "Tagged — obscured / unknown slot",
        className: "text-cyan-300 font-medium",
      };
    case "manual_tag_pending":
      return {
        text: "Tagged — awaiting match",
        className: "text-violet-300/95",
      };
    default:
      return {
        text: "Not seen",
        className: "text-slate-500",
      };
  }
}

interface Props {
  activeSlot: ScheduledClass;
  classCameraId: number;
  slotTimezone: string | null;
  clock: Date;
  tracked: Map<number, TrackedUser>;
  unknownSlots: UnknownFace[];
}

export function TeacherLiveClassRosterPanel({
  activeSlot,
  classCameraId,
  slotTimezone,
  clock,
  tracked,
  unknownSlots,
}: Props) {
  const { setCreditGetter } = useManualTagCredit();
  const sessionDate = dateStrInTimeZone(clock, slotTimezone);
  const now = clock.getTime();

  const [manualTags, setManualTags] = useState<Map<string, ManualUnknownSlotTag>>(
    () => loadTags(activeSlot.id, sessionDate),
  );
  const [search, setSearch] = useState("");

  useEffect(() => {
    setManualTags(loadTags(activeSlot.id, sessionDate));
  }, [activeSlot.id, sessionDate]);

  useEffect(() => {
    saveTags(activeSlot.id, sessionDate, manualTags);
  }, [activeSlot.id, sessionDate, manualTags]);

  /**
   * If exactly one unmatched slot is visible but the saved tag still points at an old slot id
   * (ordering changed left→right), move the tag to the current slot so the name stays attached.
   */
  useEffect(() => {
    const visible = unknownSlots.filter(
      (u) => now - u.last_seen <= UNKNOWN_SLOT_UI_MS,
    );
    if (visible.length !== 1) return;

    setManualTags((prev) => {
      const slot = visible[0];
      if (prev.has(slot.id)) return prev;

      const orphaned = [...prev.values()].filter(
        (t) => !visible.some((v) => v.id === t.unknown_slot_id),
      );
      if (orphaned.length !== 1) return prev;

      const t = orphaned[0];
      const next = new Map(prev);
      next.delete(t.unknown_slot_id);
      next.set(slot.id, { ...t, unknown_slot_id: slot.id });
      return next;
    });
  }, [unknownSlots, now, activeSlot.id]);

  const { data: roster = [], isLoading } = useQuery({
    queryKey: ["scheduled-class-roster", String(activeSlot.id)],
    queryFn: async () => {
      const { data } = await api.get<RosterRow[]>(
        `/scheduling/scheduled-classes/${activeSlot.id}/roster/`,
      );
      return data;
    },
  });

  const { data: faceSessionLive } = useQuery({
    queryKey: ["face-lecture-roster-progress", activeSlot.id, sessionDate],
    queryFn: async (): Promise<FaceLectureSessionDetail | null> => {
      const list = await fetchAllPaginated<FaceLectureSessionDetail>(
        `/attendance/face-lectures/?status=active&scheduled_class=${activeSlot.id}`,
      );
      const row =
        list.find((s) => s.session_date === sessionDate) ?? list[0] ?? null;
      if (!row) return null;
      const { data } = await api.get<FaceLectureSessionDetail>(
        `/attendance/face-lectures/${row.id}/`,
      );
      return data;
    },
    refetchInterval: 5000,
  });

  const outsiderTags = useMemo(() => {
    const byStudent = new Map<number, ManualUnknownSlotTag>();
    for (const t of manualTags.values()) {
      if (t.in_class_roster) continue;
      const prev = byStudent.get(t.student_id);
      if (!prev || t.tagged_at > prev.tagged_at) byStudent.set(t.student_id, t);
    }
    return Array.from(byStudent.values()).sort((a, b) => b.tagged_at - a.tagged_at);
  }, [manualTags]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (r) =>
        r.roll_number.toLowerCase().includes(q) ||
        rosterFullName(r).toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q),
    );
  }, [roster, search]);

  const applyTag = useCallback(
    (
      slotId: string,
      pick: {
        student_id: number;
        roll_number: string;
        display_name: string;
        in_class_roster: boolean;
        section_label: string | null;
        student_photo_url?: string | null;
      },
      coverKind: ManualCoverKind,
    ) => {
      setManualTags((prev) => {
        const next = new Map(prev);
        next.set(slotId, {
          unknown_slot_id: slotId,
          student_id: pick.student_id,
          roll_number: pick.roll_number,
          display_name: pick.display_name,
          cover_kind: coverKind,
          tagged_at: Date.now(),
          in_class_roster: pick.in_class_roster,
          section_label: pick.section_label,
          student_photo_url: pick.student_photo_url ?? null,
        });
        return next;
      });
    },
    [],
  );

  const clearTag = useCallback((slotId: string) => {
    setManualTags((prev) => {
      const next = new Map(prev);
      next.delete(slotId);
      return next;
    });
  }, []);

  useEffect(() => {
    setCreditGetter(() => {
      const live = new Set(
        unknownSlots
          .filter((u) => now - u.last_seen <= UNKNOWN_SLOT_UI_MS)
          .map((u) => u.id),
      );
      const ids: number[] = [];
      for (const [slotId, tag] of manualTags) {
        if (live.has(slotId)) {
          ids.push(tag.student_id);
        }
      }
      return [...new Set(ids)];
    });
    return () => {
      setCreditGetter(null);
    };
  }, [unknownSlots, manualTags, now, setCreditGetter]);

  const freshUnknowns = unknownSlots.filter(
    (u) => now - u.last_seen <= UNKNOWN_SLOT_UI_MS,
  );

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[380px] xl:w-[440px]">
      <div className="rounded-xl border border-white/[0.08] bg-[#161B24] p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <UserRound className="h-4 w-4 text-cyan-400" />
          Class roster · live
        </h2>
        <p className="mt-1 text-[11px] leading-relaxed text-white/50">
          {scheduledClassSubject(activeSlot)} ·{" "}
          <span className="text-white/70">{sessionDate}</span>
        </p>
        <p className="mt-2 text-[11px] text-white/45">
          Recognition drives status in real time. Tag each visible unmatched face once (reason →
          search → student); while that face slot stays on screen, roster seconds count toward
          attendance the same as a gallery match. Student photos in search help you match face to
          name. The “slot so far” bar starts after the first processed camera tick (model warm-up is
          not counted) and ignores long gaps without ticks unless your server disables this.
        </p>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input
            type="search"
            placeholder="Filter this section roster…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-white/[0.08] bg-black/25 py-2 pl-9 pr-3 text-[13px] text-white placeholder:text-white/35"
          />
        </div>

        <div className="mt-3 max-h-[min(52vh,420px)] overflow-y-auto rounded-lg border border-white/[0.06]">
          {isLoading ? (
            <p className="p-4 text-center text-[12px] text-white/45">Loading roster…</p>
          ) : filteredRoster.length === 0 ? (
            <p className="p-4 text-center text-[12px] text-white/45">No students match.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {filteredRoster.map((r) => {
                const p = presenceForStudent(
                  r.roll_number,
                  r.id,
                  tracked,
                  classCameraId,
                  unknownSlots,
                  manualTags,
                  now,
                );
                const { text, className } = presenceLabel(p);
                const presenceRow = faceSessionLive?.presences.find(
                  (x) => x.student === r.id,
                );
                const prog =
                  faceSessionLive && presenceRow
                    ? faceLectureProgressTowardPresent({
                        recognizedSeconds: presenceRow.recognized_seconds,
                        sessionStartedAt: faceSessionLive.started_at,
                        attendanceEligibleStartedAt:
                          faceSessionLive.attendance_eligible_started_at ?? null,
                        idleSecondsExcluded: faceSessionLive.idle_seconds_excluded ?? 0,
                        plannedDurationSeconds:
                          faceSessionLive.planned_duration_seconds,
                        thresholdRatio: faceSessionLive.threshold_ratio,
                        nowMs: now,
                      })
                    : null;
                return (
                  <li
                    key={r.id}
                    className="flex items-start justify-between gap-2 px-3 py-2.5 text-[12px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-[#F0F2F5]">
                        {rosterFullName(r)}
                      </div>
                      <div className="truncate text-[11px] text-white/45">{r.roll_number}</div>
                      {prog ? (
                        <div
                          className={`mt-1 leading-snug text-[10px] ${
                            prog.meetsPresent
                              ? "text-emerald-400/95"
                              : "text-white/42"
                          }`}
                        >
                          Attendance: {Math.round(prog.pctTowardPresent)}% toward present · need ~
                          {Math.round(prog.requiredSeconds)}s recognized (
                          {((faceSessionLive?.threshold_ratio ?? 0.65) * 100).toFixed(
                            0,
                          )}
                          % of ~
                          {Math.round(prog.effectiveSeconds)}s slot so far)
                        </div>
                      ) : null}
                    </div>
                    <span className={`shrink-0 text-right text-[11px] ${className}`}>{text}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {outsiderTags.length > 0 ? (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/[0.08] p-4">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-orange-100">
            <AlertTriangle className="h-4 w-4 shrink-0 text-orange-300" />
            Tagged — not on this section roster
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-orange-100/75">
            You linked an unmatched face to a student outside this class section. They stay tracked
            here for this period only (browser session).
          </p>
          <ul className="mt-3 divide-y divide-orange-500/20 rounded-lg border border-orange-500/15 bg-black/20">
            {outsiderTags.map((tag) => {
              const p = presenceForStudent(
                tag.roll_number,
                tag.student_id,
                tracked,
                classCameraId,
                unknownSlots,
                manualTags,
                now,
              );
              const { text, className } = presenceLabel(p);
              const op = faceSessionLive?.presences.find(
                (x) => x.student === tag.student_id,
              );
              const oprog =
                faceSessionLive && op
                  ? faceLectureProgressTowardPresent({
                      recognizedSeconds: op.recognized_seconds,
                      sessionStartedAt: faceSessionLive.started_at,
                      attendanceEligibleStartedAt:
                        faceSessionLive.attendance_eligible_started_at ?? null,
                      idleSecondsExcluded: faceSessionLive.idle_seconds_excluded ?? 0,
                      plannedDurationSeconds: faceSessionLive.planned_duration_seconds,
                      thresholdRatio: faceSessionLive.threshold_ratio,
                      nowMs: now,
                    })
                  : null;
              return (
                <li
                  key={tag.student_id}
                  className="flex flex-col gap-0.5 px-3 py-2.5 text-[12px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <StudentSearchAvatar
                        photoUrl={tag.student_photo_url}
                        label={tag.display_name}
                        sizeClass="h-10 w-10"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-orange-50">{tag.display_name}</div>
                        <div className="truncate text-[11px] text-orange-200/70">{tag.roll_number}</div>
                        {oprog ? (
                          <div
                            className={`mt-1 text-[10px] leading-snug ${
                              oprog.meetsPresent
                                ? "text-emerald-400/95"
                                : "text-orange-200/55"
                            }`}
                          >
                            Attendance: {Math.round(oprog.pctTowardPresent)}% toward present · need ~
                            {Math.round(oprog.requiredSeconds)}s (
                            {((faceSessionLive?.threshold_ratio ?? 0.65) * 100).toFixed(
                              0,
                            )}
                            % rule)
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <span className={`shrink-0 text-right text-[11px] ${className}`}>{text}</span>
                  </div>
                  {tag.section_label ? (
                    <p className="text-[10px] text-orange-200/60">
                      Other section: {tag.section_label}
                    </p>
                  ) : (
                    <p className="text-[10px] text-orange-200/60">Other section (no cohort label)</p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold text-amber-100">
          <HelpCircle className="h-4 w-4 shrink-0 text-amber-300" />
          Unmatched / covered faces
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-amber-100/70">
          <strong className="font-semibold text-amber-50">Flow:</strong> choose a reason → search by
          roll or name → tag once. The live crop and the student photo help you confirm the right
          person. While this face slot is visible, their attendance seconds accrue like a normal
          match.
        </p>
        <div className="mt-3 space-y-2">
          {freshUnknowns.length === 0 ? (
            <p className="text-[12px] text-amber-100/50">
              No unmatched faces on this feed right now.
            </p>
          ) : (
            freshUnknowns.map((slot) => (
              <UnknownFaceTagCard
                key={slot.id}
                slot={slot}
                scheduledClassId={activeSlot.id}
                manualTags={manualTags}
                applyTag={applyTag}
                clearTag={clearTag}
              />
            ))
          )}
        </div>
      </div>
    </aside>
  );
}

function UnknownFaceTagCard({
  slot,
  scheduledClassId,
  manualTags,
  applyTag,
  clearTag,
}: {
  slot: UnknownFace;
  scheduledClassId: number;
  manualTags: Map<string, ManualUnknownSlotTag>;
  applyTag: (
    slotId: string,
    pick: {
      student_id: number;
      roll_number: string;
      display_name: string;
      in_class_roster: boolean;
      section_label: string | null;
      student_photo_url?: string | null;
    },
    coverKind: ManualCoverKind,
  ) => void;
  clearTag: (slotId: string) => void;
}) {
  const [coverKind, setCoverKind] = useState<ManualCoverKind>("unknown_face");
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q.trim());

  const { data: searchHits = [], isFetching } = useQuery({
    queryKey: ["student-tag-search", scheduledClassId, deferredQ],
    queryFn: async () => {
      const { data } = await api.get<{ results: StudentTagSearchRow[] }>(
        `/scheduling/scheduled-classes/${scheduledClassId}/student-tag-search/`,
        { params: { q: deferredQ } },
      );
      return data.results;
    },
    enabled: deferredQ.length >= 2,
    staleTime: 20_000,
  });

  const existing = manualTags.get(slot.id);
  const unknownSrc = slot.preview?.trim() ? slot.preview : null;

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#0F1218] p-3 text-[12px]">
      <div className="flex items-start gap-2.5">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-black/50 ring-1 ring-white/10">
          {unknownSrc ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={unknownSrc}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[9px] text-white/35">
              Live
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 font-medium text-[#F0F2F5]">
              {existing ? (
                <span className="truncate">
                  {existing.display_name}{" "}
                  <span className="font-normal text-white/55">({existing.roll_number})</span>
                </span>
              ) : (
                <>Face #{(slot.slot_index ?? 0) + 1}</>
              )}
            </span>
            <span className="shrink-0 text-[10px] text-white/45">
              {existing ? "Tagged" : slot.ghost ? "Hold" : "Unmatched"}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-white/40">Camera crop for this slot</p>
        </div>
      </div>

      {existing ? (
        <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
          <div className="flex items-start gap-2.5">
            <StudentSearchAvatar
              photoUrl={existing.student_photo_url}
              label={existing.display_name}
              sizeClass="h-14 w-14 rounded-md"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-emerald-300/90">
                Tagged student (gallery)
              </p>
              <p className="text-[11px] text-white/80">
                Compare the face crop above with this profile photo before clearing.
              </p>
            </div>
          </div>
          {!existing.in_class_roster ? (
            <p className="flex items-start gap-1.5 text-[11px] text-orange-200/90">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Not on this section roster
                {existing.section_label ? ` — ${existing.section_label}` : ""}.
              </span>
            </p>
          ) : null}
          <p className="text-[11px] text-white/50">
            Reason:{" "}
            {COVER_OPTIONS.find((o) => o.value === existing.cover_kind)?.label ??
              existing.cover_kind}
          </p>
          <p className="text-[10px] text-white/40">
            Attendance seconds accrue while this unknown slot stays visible on the feed.
          </p>
          <button
            type="button"
            onClick={() => clearTag(slot.id)}
            className="text-[11px] text-rose-300 underline hover:text-rose-200"
          >
            Clear tag
          </button>
        </div>
      ) : (
        <>
          <label className="mt-2 block text-[10px] font-medium uppercase tracking-wide text-white/45">
            1 · Reason
          </label>
          <select
            value={coverKind}
            onChange={(e) => setCoverKind(e.target.value as ManualCoverKind)}
            className="mt-1 w-full rounded-md border border-white/[0.08] bg-black/40 px-2 py-1.5 text-[11px] text-white"
          >
            {COVER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <label className="mt-3 block text-[10px] font-medium uppercase tracking-wide text-white/45">
            2 · Find student (section + institution)
          </label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/35" />
            <input
              type="search"
              placeholder="Type at least 2 characters (roll or name)…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="w-full rounded-md border border-white/[0.08] bg-black/30 py-1.5 pl-8 pr-2 text-[11px] text-white placeholder:text-white/35"
            />
          </div>

          <div className="mt-2 max-h-36 overflow-y-auto rounded border border-white/[0.06]">
            {deferredQ.length < 2 ? (
              <p className="p-2 text-[11px] text-white/45">Keep typing to search.</p>
            ) : isFetching ? (
              <p className="p-2 text-[11px] text-white/45">Searching…</p>
            ) : searchHits.length === 0 ? (
              <p className="p-2 text-[11px] text-white/45">No students match.</p>
            ) : (
              searchHits.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center gap-2 border-b border-white/[0.04] px-2 py-2 last:border-0"
                >
                  <StudentSearchAvatar
                    photoUrl={row.photo}
                    label={searchRowName(row)}
                    sizeClass="h-10 w-10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium text-white/90">
                      {searchRowName(row)}{" "}
                      <span className="font-normal text-white/55">({row.roll_number})</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {row.in_class_roster ? (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-200">
                          This section
                        </span>
                      ) : (
                        <span className="rounded bg-orange-500/25 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-orange-200">
                          Other section
                        </span>
                      )}
                      {row.section_label ? (
                        <span className="truncate text-[10px] text-white/45">{row.section_label}</span>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded bg-cyan-600/85 px-2 py-1 text-[10px] font-semibold text-white hover:bg-cyan-500"
                    onClick={() =>
                      applyTag(
                        slot.id,
                        {
                          student_id: row.id,
                          roll_number: row.roll_number,
                          display_name: searchRowName(row),
                          in_class_roster: row.in_class_roster,
                          section_label: row.section_label,
                          student_photo_url: row.photo ?? null,
                        },
                        coverKind,
                      )
                    }
                  >
                    Tag once
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

