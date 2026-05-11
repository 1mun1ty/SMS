"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { isAxiosError } from "axios";
import { api } from "@/lib/api";
import {
  ACADEMIC_DEPARTMENTS,
  ACADEMIC_SEASONS,
  ACADEMIC_SEMESTERS,
  academicBatchYears,
  programsForDepartment,
} from "@/lib/academicOptions";
import type {
  Camera,
  Course,
  Room,
  Section,
  SectionFilterOptions,
  TeachingAssignmentRow,
} from "@/lib/types";
import { cameraSupportsServerPull } from "@/lib/faceAttendanceSchedule";
import {
  WEEKDAY_LABELS,
  fetchAllPaginated,
  fetchSectionsByCohort,
  formatTime12h,
} from "@/lib/scheduling";
import { DEMO_COURSE_CODES_HINT } from "@/lib/schedulingPresets";
import { useAuthStore } from "@/store/auth";

const DEFAULT_SCHED_DEPT = ACADEMIC_DEPARTMENTS[0];

function formatScheduleSaveError(err: unknown): string {
  if (err instanceof Error && !(isAxiosError(err) && err.response)) {
    return err.message || "Could not save.";
  }
  if (isAxiosError(err) && err.response?.data != null) {
    const data = err.response.data as unknown;
    if (typeof data === "string") return data.slice(0, 500);
    if (typeof data === "object" && data !== null) {
      const o = data as Record<string, unknown>;
      if (typeof o.detail === "string") return o.detail;
      if (Array.isArray(o.detail)) {
        return o.detail
          .map((x) => (typeof x === "string" ? x : JSON.stringify(x)))
          .join("; ");
      }
      const lines: string[] = [];
      for (const [key, val] of Object.entries(o)) {
        if (key === "detail") continue;
        if (Array.isArray(val))
          lines.push(`${key}: ${val.map(String).join(", ")}`);
        else if (typeof val === "string") lines.push(`${key}: ${val}`);
        else if (val != null) lines.push(`${key}: ${JSON.stringify(val)}`);
      }
      if (lines.length) return lines.join(" ");
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return "Could not save.";
}

function mergeSortedUnique(
  base: readonly string[],
  extra: string[] | undefined,
): string[] {
  return [...new Set([...base, ...(extra ?? [])])].sort((a, b) =>
    a.localeCompare(b),
  );
}

/** Same Camera rows as Live Monitor — prefer teacher-owned & server-pullable feeds. */
function pickDefaultLiveMonitorCameraForSchedule(
  cameras: Camera[],
  userId: number | undefined,
): number | "" {
  if (!cameras.length) return "";

  const mine = userId
    ? cameras.filter((c) => c.created_by === userId)
    : [];
  const pool = mine.length ? mine : cameras;

  const sorted = [...pool].sort((a, b) => {
    const sa = cameraSupportsServerPull(a) ? 0 : 1;
    const sb = cameraSupportsServerPull(b) ? 0 : 1;
    return sa - sb || a.name.localeCompare(b.name);
  });
  return sorted[0]?.id ?? "";
}

export default function NewScheduledClassPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const userId = useAuthStore((s) => s.user?.id);
  const defaultYear = new Date().getFullYear();
  const cameraDefaultAppliedRef = useRef(false);

  const [department, setDepartment] = useState<string>(DEFAULT_SCHED_DEPT);
  const [program, setProgram] = useState<string>(
    () => programsForDepartment(DEFAULT_SCHED_DEPT)[0] ?? "",
  );
  const [batchYear, setBatchYear] = useState<number>(defaultYear);
  const [season, setSeason] = useState<"FA" | "SP" | "SU">("FA");
  const [semester, setSemester] = useState<number>(1);
  const [sectionId, setSectionId] = useState<number | "">("");
  const [roomId, setRoomId] = useState<number | "">("");
  const [classroomCameraId, setClassroomCameraId] = useState<number | "">("");
  const [courseId, setCourseId] = useState<number | "">("");
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:30");

  useEffect(() => {
    if (role === "student") router.replace("/portal");
  }, [role, router]);

  const { data: teachingAssignmentRows = [] } = useQuery({
    queryKey: ["my-teaching-assignments"],
    queryFn: async () => {
      const { data } = await api.get<TeachingAssignmentRow[]>(
        "/teachers/teaching-assignments/",
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: role === "teacher",
  });

  const assignmentMode = teachingAssignmentRows.length > 0;

  const coursesFromAssignments = useMemo(() => {
    const byId = new Map<number, Pick<Course, "id" | "code" | "name">>();
    for (const row of teachingAssignmentRows) {
      byId.set(row.course.id, row.course);
    }
    return [...byId.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [teachingAssignmentRows]);

  const sectionsForSelectedCourse = useMemo(() => {
    if (!assignmentMode || courseId === "") return [];
    const cid = Number(courseId);
    const byId = new Map<number, Section>();
    for (const row of teachingAssignmentRows) {
      if (row.course.id !== cid) continue;
      byId.set(row.section.id, row.section);
    }
    return [...byId.values()].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
  }, [assignmentMode, teachingAssignmentRows, courseId]);

  useEffect(() => {
    if (!assignmentMode || coursesFromAssignments.length === 0) return;
    setCourseId((prev) => {
      if (prev !== "" && coursesFromAssignments.some((c) => c.id === prev)) {
        return prev;
      }
      return coursesFromAssignments[0].id;
    });
  }, [assignmentMode, coursesFromAssignments]);

  useEffect(() => {
    if (!assignmentMode || courseId === "") return;
    const secs = sectionsForSelectedCourse;
    if (secs.length === 0) {
      setSectionId("");
      return;
    }
    setSectionId((prev) => {
      if (prev !== "" && secs.some((s) => s.id === prev)) return prev;
      return secs[0].id;
    });
  }, [assignmentMode, courseId, sectionsForSelectedCourse]);

  useEffect(() => {
    if (!assignmentMode || sectionId === "") return;
    const sec = teachingAssignmentRows.find((r) => r.section.id === sectionId)?.section;
    if (!sec) return;
    setDepartment(sec.department);
    setProgram(sec.program);
    setBatchYear(sec.batch_year);
    setSeason(sec.season as "FA" | "SP" | "SU");
    setSemester(sec.semester);
  }, [assignmentMode, sectionId, teachingAssignmentRows]);

  const { data: dbDeptExtras } = useQuery({
    queryKey: ["section-filter-options-departments"],
    queryFn: async () => {
      const { data } = await api.get<SectionFilterOptions>(
        "/scheduling/sections/filter-options/",
      );
      return data;
    },
    enabled: role === "teacher",
  });

  const departments = useMemo(
    () => mergeSortedUnique(ACADEMIC_DEPARTMENTS, dbDeptExtras?.departments),
    [dbDeptExtras?.departments],
  );

  const { data: programFilter } = useQuery({
    queryKey: ["section-filter-options-programs", department],
    queryFn: async () => {
      const { data } = await api.get<SectionFilterOptions>(
        `/scheduling/sections/filter-options/?department=${encodeURIComponent(department)}`,
      );
      return data;
    },
    enabled: role === "teacher" && Boolean(department?.trim()),
  });

  const programOptions = useMemo(
    () => programsForDepartment(department, programFilter?.programs),
    [department, programFilter?.programs],
  );

  useEffect(() => {
    if (programOptions.length === 0) return;
    if (programOptions.includes(program)) return;
    setProgram(programOptions[0] ?? program);
    setSectionId("");
  }, [programOptions, program]);

  const batchYears = useMemo(() => academicBatchYears(), []);

  const cohortReady = Boolean(
    department &&
      program &&
      batchYear &&
      season &&
      semester >= 1,
  );

  const { data: sectionRows = [], isFetching: sectionsLoading } = useQuery({
    queryKey: [
      "schedule-section-rows",
      department,
      program,
      batchYear,
      season,
      semester,
    ],
    queryFn: () =>
      fetchSectionsByCohort({
        department,
        program,
        batch_year: batchYear,
        season,
        semester,
      }),
    enabled: role === "teacher" && cohortReady && !assignmentMode,
  });

  useEffect(() => {
    if (assignmentMode) return;
    if (!cohortReady) {
      setSectionId("");
      return;
    }
    if (sectionRows.length === 0) {
      setSectionId("");
      return;
    }
    setSectionId((prev) => {
      if (prev !== "" && sectionRows.some((s) => s.id === prev)) return prev;
      return sectionRows[0].id;
    });
  }, [assignmentMode, cohortReady, sectionRows]);

  const {
    data: allRooms = [],
    isError: roomsError,
    error: roomsErr,
  } = useQuery({
    queryKey: ["rooms-all"],
    queryFn: () => fetchAllPaginated<Room>("/scheduling/rooms/"),
    enabled: role === "teacher",
  });

  const {
    data: allCourses = [],
    isError: coursesError,
  } = useQuery({
    queryKey: ["courses-all"],
    queryFn: () => fetchAllPaginated<Course>("/students/courses/"),
    enabled: role === "teacher" && !assignmentMode,
  });

  const { data: allCameras = [] } = useQuery({
    queryKey: ["cameras-schedule-class"],
    queryFn: () => fetchAllPaginated<Camera>("/monitoring/cameras/"),
    enabled: role === "teacher",
  });

  useEffect(() => {
    if (!allCameras.length || cameraDefaultAppliedRef.current) return;
    cameraDefaultAppliedRef.current = true;
    const id = pickDefaultLiveMonitorCameraForSchedule(allCameras, userId);
    if (id !== "") setClassroomCameraId(id);
  }, [allCameras, userId]);

  useEffect(() => {
    if (roomsError && roomsErr) {
      toast.error("Could not load rooms. Check your connection or try again.");
    }
  }, [roomsError, roomsErr]);

  useEffect(() => {
    if (coursesError) {
      toast.error("Could not load courses.");
    }
  }, [coursesError]);

  const scheduleCohortReady =
    assignmentMode &&
    courseId !== "" &&
    sectionId !== "" &&
    sectionsForSelectedCourse.length > 0;
  const scheduleLegacyReady = !assignmentMode && cohortReady;
  const scheduleReady = scheduleCohortReady || scheduleLegacyReady;

  const createMut = useMutation({
    mutationFn: async () => {
      if (!scheduleReady || !roomId) {
        throw new Error(
          assignmentMode
            ? "Choose course, section, and room from your assignments."
            : "Choose cohort fields and a room.",
        );
      }
      if (assignmentMode && (courseId === "" || sectionId === "")) {
        throw new Error("Choose a course and section from your assigned list.");
      }
      if (allCameras.length > 0 && classroomCameraId === "") {
        throw new Error(
          "Choose which Live Monitor camera to use for face attendance this period. Add or fix cameras under Live Monitor if the list is wrong.",
        );
      }
      const payload: Record<string, unknown> = {
        room: roomId,
        day_of_week: dayOfWeek,
        start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
        end_time: endTime.length === 5 ? `${endTime}:00` : endTime,
      };
      if (classroomCameraId !== "") {
        payload.classroom_camera = classroomCameraId;
      }
      if (assignmentMode) {
        payload.section = sectionId;
        payload.course = courseId;
      } else if (sectionId !== "") {
        payload.section = sectionId;
      } else {
        payload.auto_pick_section = true;
        payload.department = department;
        payload.program = program;
        payload.batch_year = batchYear;
        payload.season = season;
        payload.semester = semester;
      }
      if (!assignmentMode && courseId !== "") payload.course = courseId;
      await api.post("/scheduling/scheduled-classes/", payload);
    },
    onSuccess: async () => {
      toast.success("Class scheduled — students in that section were notified.");
      await qc.invalidateQueries({ queryKey: ["scheduled-classes"] });
      await qc.invalidateQueries({ queryKey: ["schedule-section-rows"] });
      router.push("/portal/classes");
    },
    onError: (err: unknown) => {
      toast.error(formatScheduleSaveError(err));
    },
  });

  if (role === "student") return null;

  return (
    <div className="max-w-2xl">
      <Link
        href="/portal/classes"
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        <ArrowLeft className="h-4 w-4" />
        Schedule
      </Link>

      <h1 className="mt-4 text-2xl font-bold text-gray-900 dark:text-white">
        Schedule a weekly class
      </h1>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {assignmentMode ? (
          <>
            Your administrator assigned specific{" "}
            <strong className="font-medium text-gray-700 dark:text-gray-300">
              courses and sections
            </strong>{" "}
            to you (Admin → Courses &amp; sections). Choose the pair for this weekly slot,
            then room, camera, and time. For face attendance use a camera from{" "}
            <Link
              href="/portal/monitoring"
              className="font-medium text-brand-700 underline hover:no-underline dark:text-brand-300"
            >
              Live Monitor
            </Link>
            .
          </>
        ) : (
          <>
            Same cohort fields as admin student enrollment. Choose a room and time. For face
            attendance you reuse a camera you already added under{" "}
            <Link
              href="/portal/monitoring"
              className="font-medium text-brand-700 underline hover:no-underline dark:text-brand-300"
            >
              Live Monitor
            </Link>
            — one feed is used for live tiles and for this class slot when the bell rings.
          </>
        )}
      </p>

      <div className="mt-8 space-y-6">
        {assignmentMode ? (
          <section className="card space-y-4">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              Course &amp; section
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Only combinations your admin assigned appear here. You receive a portal
              notification when a new assignment is added.
            </p>
            <div>
              <label className="label" htmlFor="asg-course">
                Course
              </label>
              <select
                id="asg-course"
                className="input"
                value={courseId === "" ? "" : courseId}
                onChange={(e) => {
                  const v = e.target.value ? Number(e.target.value) : "";
                  setCourseId(v);
                  setSectionId("");
                }}
              >
                {coursesFromAssignments.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="asg-section">
                Section
              </label>
              <select
                id="asg-section"
                className="input"
                value={sectionId === "" ? "" : sectionId}
                disabled={sectionsForSelectedCourse.length === 0}
                onChange={(e) =>
                  setSectionId(e.target.value ? Number(e.target.value) : "")
                }
              >
                {sectionsForSelectedCourse.length === 0 ? (
                  <option value="">No section for this course</option>
                ) : (
                  sectionsForSelectedCourse.map((s) => (
                    <option key={s.id} value={s.id}>
                      Section {s.label} · {s.department} / {s.program} · batch{" "}
                      {s.batch_year} {s.season} S{s.semester}
                    </option>
                  ))
                )}
              </select>
            </div>
          </section>
        ) : (
        <section className="card space-y-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Section (cohort)
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Dropdowns match the admin portal. The Section list loads from the
            database; when it is empty you can still save — the server attaches the
            schedule to the cohort&apos;s primary section.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="sch-dept">
                Department
              </label>
              <select
                id="sch-dept"
                className="input"
                value={department}
                onChange={(e) => {
                  const d = e.target.value;
                  setDepartment(d);
                  const opts = programsForDepartment(d);
                  setProgram((prev) =>
                    opts.includes(prev) ? prev : opts[0] ?? prev,
                  );
                  setSectionId("");
                }}
              >
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sch-prog">
                Program code
              </label>
              <select
                id="sch-prog"
                className="input"
                value={program}
                onChange={(e) => {
                  setProgram(e.target.value);
                  setSectionId("");
                }}
              >
                {programOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sch-batch">
                Batch year
              </label>
              <select
                id="sch-batch"
                className="input"
                value={batchYear}
                onChange={(e) => {
                  setBatchYear(Number(e.target.value));
                  setSectionId("");
                }}
              >
                {batchYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sch-season">
                Season
              </label>
              <select
                id="sch-season"
                className="input"
                value={season}
                onChange={(e) => {
                  setSeason(e.target.value as "FA" | "SP" | "SU");
                  setSectionId("");
                }}
              >
                {ACADEMIC_SEASONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="sch-sem">
                Semester
              </label>
              <select
                id="sch-sem"
                className="input"
                value={semester}
                onChange={(e) => {
                  setSemester(Number(e.target.value));
                  setSectionId("");
                }}
              >
                {ACADEMIC_SEMESTERS.map((n) => (
                  <option key={n} value={n}>
                    Semester {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="sch-section">
              Section
            </label>
            <select
              id="sch-section"
              className="input"
              value={sectionId === "" ? "" : sectionId}
              disabled={
                !cohortReady || sectionsLoading || sectionRows.length === 0
              }
              onChange={(e) =>
                setSectionId(e.target.value ? Number(e.target.value) : "")
              }
            >
              <option value="">
                {sectionsLoading
                  ? "Loading sections…"
                  : sectionRows.length === 0
                    ? "No section row yet — Save schedule will create/use primary section"
                    : "Select section"}
              </option>
              {sectionRows.map((s: Section) => (
                <option key={s.id} value={s.id}>
                  Section {s.label} · max {s.max_students ?? 40} students
                </option>
              ))}
            </select>
          </div>
        </section>
        )}

        <section className="card space-y-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Class details
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="sch-room">
                Room
              </label>
              <select
                id="sch-room"
                className="input"
                value={roomId === "" ? "" : roomId}
                onChange={(e) =>
                  setRoomId(e.target.value ? Number(e.target.value) : "")
                }
              >
                <option value="">
                  {allRooms.length === 0
                    ? "No rooms yet — seed demo data (see note below)"
                    : "Choose room"}
                </option>
                {allRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code}
                    {r.building ? ` · ${r.building}` : ""}
                  </option>
                ))}
              </select>
              {allRooms.length === 0 ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Admins: from the{" "}
                  <code className="rounded bg-gray-100 px-1 font-mono text-[11px] dark:bg-gray-800">
                    backend
                  </code>{" "}
                  folder run{" "}
                  <code className="rounded bg-gray-100 px-1 font-mono text-[11px] dark:bg-gray-800">
                    python manage.py seed_scheduling_demo
                  </code>
                  , then reload this page. Demo room codes: DEMO-101, DEMO-102, LAB-TEST-A.
                </p>
              ) : null}
            </div>

            <div className="sm:col-span-2">
              <label className="label" htmlFor="sch-classroom-cam">
                Live Monitor camera for face attendance
              </label>
              <select
                id="sch-classroom-cam"
                className="input"
                value={classroomCameraId === "" ? "" : classroomCameraId}
                onChange={(e) =>
                  setClassroomCameraId(
                    e.target.value ? Number(e.target.value) : "",
                  )
                }
              >
                <option value="">
                  {allCameras.length === 0
                    ? "No cameras yet — add under Live Monitor first"
                    : "Choose camera…"}
                </option>
                {allCameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.name} ({cam.source_type})
                  </option>
                ))}
              </select>
              {allCameras.length === 0 ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Open{" "}
                  <Link
                    href="/portal/monitoring"
                    className="font-medium text-brand-700 underline dark:text-brand-300"
                  >
                    Live Monitor
                  </Link>{" "}
                  and create your classroom feed (e.g. MJPEG / snapshot / RTSP for hands-off
                  server capture). You can save this schedule without a camera and attach one
                  later by editing the class.
                </p>
              ) : (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  This is the same camera entity as in Live Monitor — usually pick the tile you
                  already watch for that room. During class time the backend pulls MJPEG /
                  snapshot / RTSP here automatically; <strong>webcam</strong> sources still need
                  the Face attendance page open because only the browser can access them.
                </p>
              )}
            </div>

            {!assignmentMode ? (
              <div className="sm:col-span-2">
                <label className="label" htmlFor="sch-course">
                  Course (optional)
                </label>
                <select
                  id="sch-course"
                  className="input"
                  value={courseId === "" ? "" : courseId}
                  onChange={(e) =>
                    setCourseId(e.target.value ? Number(e.target.value) : "")
                  }
                >
                  <option value="">None — label shows as “Class” in the timetable</option>
                  {allCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
                {allCourses.length === 0 ? (
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    Same seed command adds demo courses ({DEMO_COURSE_CODES_HINT.join(", ")}).
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="sm:col-span-2">
              <label className="label" htmlFor="sch-day">
                Day of week
              </label>
              <select
                id="sch-day"
                className="input"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
              >
                {WEEKDAY_LABELS.map((label, i) => (
                  <option key={label} value={i}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="label" htmlFor="sch-start">
                Start
              </label>
              <input
                id="sch-start"
                type="time"
                className="input"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {formatTime12h(startTime)}
              </p>
            </div>
            <div>
              <label className="label" htmlFor="sch-end">
                End
              </label>
              <input
                id="sch-end"
                type="time"
                className="input"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {formatTime12h(endTime)}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={createMut.isPending}
            onClick={() => createMut.mutate()}
            className="btn-primary"
          >
            {createMut.isPending ? "Saving…" : "Save schedule"}
          </button>
        </section>
      </div>
    </div>
  );
}
