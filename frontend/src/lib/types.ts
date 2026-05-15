export type Role = "admin" | "teacher" | "student";

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  phone: string;
  avatar: string | null;
  is_active: boolean;
  date_joined: string;
  /** Student/teacher chose alternate login password in portal (not admin-only secret). */
  portal_password_configured?: boolean;
}

export interface Course {
  id: number;
  code: string;
  name: string;
  catalog_department?: string;
  semester?: number | null;
  description: string;
  teacher: number | null;
  created_at: string;
}

export interface Section {
  id: number;
  department: string;
  program: string;
  batch_year: number;
  season: string;
  semester: number;
  label: string;
  max_students?: number;
}

/** Distinct cohort dimensions for scheduling dropdowns (from API). */
export interface SectionFilterOptions {
  departments: string[];
  programs: string[];
  batch_years: number[];
  seasons: string[];
  semesters: number[];
}

export interface Student {
  id: number;
  user: User;
  roll_number: string;
  department: string;
  program: string;
  batch_year: number | null;
  season: "FA" | "SP" | "SU";
  semester: number | null;
  section?: Section | null;
  address: string;
  date_of_birth: string | null;
  guardian_name: string;
  guardian_phone: string;
  courses: Course[];
  photo: string | null;
  is_face_enrolled: boolean;
  created_at: string;
  updated_at: string;
}

export interface Teacher {
  id: number;
  user: User;
  employee_id: string;
  department: string;
  designation:
    | "lecturer"
    | "asst_prof"
    | "assoc_prof"
    | "professor"
    | "hod";
  qualification: string;
  specialization: string;
  join_date: string | null;
  address: string;
  date_of_birth: string | null;
  photo: string | null;
  is_face_enrolled: boolean;
  created_at: string;
  updated_at: string;
}

/** Nested row from GET /teachers/teaching-assignments/ (admin + teacher). */
export interface TeachingAssignmentRow {
  id: number;
  created_at: string;
  teacher: Pick<Teacher, "id" | "employee_id"> & {
    user: Pick<User, "id" | "first_name" | "last_name" | "email">;
  };
  course: Pick<Course, "id" | "code" | "name">;
  section: Section;
}

export interface MonitoringSession {
  id: number;
  title: string;
  session_type: "live" | "video" | "image";
  status: "pending" | "processing" | "completed" | "failed";
  video_file: string | null;
  camera: number | null;
  camera_name: string | null;
  started_by: number | null;
  started_at: string;
  ended_at: string | null;
  detection_count: number;
}

export type CameraSourceType = "webcam" | "mjpeg" | "snapshot" | "rtsp";

export interface Camera {
  id: number;
  name: string;
  location: string;
  source_type: CameraSourceType;
  /** When set, backend pulls frames this way (e.g. mislabeled "webcam" + IP URL → mjpeg). */
  server_transport?: CameraSourceType | null;
  url: string;
  username: string;
  is_active: boolean;
  detection_enabled: boolean;
  needs_transcode: boolean;
  is_browser_native: boolean;
  created_by: number | null;
  created_by_email: string | null;
  created_at: string;
  updated_at: string;
}

export type CameraStreamStatus =
  | "idle"
  | "starting"
  | "running"
  | "stopped"
  | "error"
  | "browser_native"
  | "noop";

export interface CameraStreamInfo {
  status: CameraStreamStatus;
  hls_url?: string;
  detail?: string;
  uptime?: number;
}

export interface BoundingBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  confidence: number;
}

export interface DetectedUserInfo {
  id: number;
  role: Role;
  kind: "student" | "teacher" | "admin";
  display_name: string;
  email: string;
  phone: string;
  avatar: string | null;
  identifier: string | null;
  department: string | null;

  // Student-specific
  program?: string;
  batch_year?: number | null;
  season?: "FA" | "SP" | "SU";
  semester?: number | null;
  guardian_name?: string;
  guardian_phone?: string;

  // Teacher-specific
  designation?: Teacher["designation"];
  qualification?: string;
  specialization?: string;

  address?: string;
}

export interface FaceMatch {
  user_id: number;
  score: number;
  user: DetectedUserInfo | null;
}

export interface AnalyzeImageResponse {
  bodies: (BoundingBox & { class_id: number })[];
  faces: BoundingBox[];
  matches: (FaceMatch | null)[];
  session_id?: number | null;
  camera_id?: number | null;
  frame_width?: number;
  frame_height?: number;
  /** Backend timings (ms). Present for server-side cameras. */
  capture_ms?: number | null;
  inference_ms?: number | null;
  total_ms?: number | null;
  /** Unix epoch (ms) when the worker produced this result. */
  produced_at_ms?: number;
  /** Worker inference cap (Hz). */
  worker_max_hz?: number;
  /** True on first /analyze-frame/ polls before the background worker has a frame. */
  warming_up?: boolean;
  error?: string | null;
  /** Single frame: heavy overlap between two person boxes (worker only). */
  contact_hint?: boolean;
  /**
   * Worker only: sustained heavy overlap across consecutive frames — possible
   * physical contact; **not** a fight classifier. Tune via env on the server.
   */
  contact_alert?: boolean;
}

export interface DashboardStats {
  students: number;
  monitoring_sessions: number;
  detections: number;
  attendance_records: number;
  attendance_breakdown: {
    present: number;
    absent: number;
    late: number;
  };
}

/** GET /reports/admin-overview/ — admin dashboard + live slices (poll ~5s). */
export interface AdminOverviewResponse extends DashboardStats {
  cameras: {
    id: number;
    name: string;
    location: string;
    status: "live" | "idle" | "error";
  }[];
  attendance_today: {
    present: number;
    late: number;
    absent: number;
    total: number;
  };
  recent_activity: {
    at: string;
    kind: string;
    text: string;
    initials: string;
    color_key: string;
  }[];
  unknown_incidents: number;
}

/** GET /reports/teacher/attendance/ — subject → section → weekly slot → lectures. */
export interface TeacherSubjectSectionLecture {
  subject_title: string;
  course_id: number | null;
  course_code: string | null;
  section_id: number | null;
  section_label: string;
  section_cohort: string;
  roster_students: number;
  scheduled_class_id: number;
  slot_summary: string;
  room_code: string | null;
  lecture_count: number;
  lectures: {
    session_id: number;
    session_date: string;
    present: number;
    absent: number;
    total: number;
  }[];
  slot_face_present: number;
  slot_face_absent: number;
}

export interface TeacherSectionSummary {
  section_id: number;
  label: string;
  cohort: string;
  roster_students: number;
  finalized_lectures: number;
  total_present_marks: number;
  total_absent_marks: number;
}

export interface TeacherTeachingCourse {
  course_id: number;
  code: string;
  name: string;
  scheduled_slots: number;
}

export interface TeacherAssignmentSection {
  section_id: number;
  label: string;
  cohort: string;
  roster_students: number;
  /** True when this course–section pair was added under Django Admin → Teaching assignments. */
  from_admin_assignment?: boolean;
}

export interface TeacherTeachingAssignment {
  course_id: number;
  code: string;
  name: string;
  catalog_instructor: boolean;
  scheduled_slots: number;
  section_count: number;
  sections: TeacherAssignmentSection[];
}

export interface TeacherScopeMeta {
  courses_count: number;
  sections_distinct_count: number;
  portal_assignments_count?: number;
  uses_portal_assignments?: boolean;
  /** When true, API limits the report to admin teaching-assignment pairs only. */
  assignments_strict_scope?: boolean;
}

export interface TeacherAttendanceAnalytics {
  teacher_id: number;
  date_from: string | null;
  date_to: string | null;
  /** When true, course→section lists use admin “Teaching assignments” first. */
  uses_portal_assignments?: boolean;
  filters_applied?: {
    course_id: number | null;
    section_id: number | null;
  };
  scope_meta?: TeacherScopeMeta;
  teaching_assignments?: TeacherTeachingAssignment[];
  overview: {
    face_lecture_sessions: number;
    face_student_marks: { present: number; absent: number; total: number };
    manual_records: {
      total: number;
      present: number;
      absent: number;
      late: number;
    };
    manual_sessions_distinct: number;
    scheduled_slots: number;
    roster_students: number;
    /** Sections linked to your timetable or containing students enrolled in your assigned courses. */
    sections_in_scope?: number;
    /** Courses where you are set as the instructor (`Course.teacher`). */
    courses_teaching?: number;
    /** Courses you appear on (catalog + timetable). */
    courses_in_scope?: number;
  };
  section_summaries: TeacherSectionSummary[];
  subject_section_lectures: TeacherSubjectSectionLecture[];
  teaching_courses?: TeacherTeachingCourse[];
}

export interface Room {
  id: number;
  code: string;
  name: string;
  building: string;
  capacity: number | null;
}

export interface ScheduledClass {
  id: number;
  section: number;
  section_detail: Section;
  room: number;
  room_detail: Room;
  /** Monitoring camera used for automatic face attendance for this slot. */
  classroom_camera: number | null;
  classroom_camera_detail?: Camera | null;
  teacher: number;
  course: number | null;
  course_detail?: Course | null;
  title: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  created_at: string;
  updated_at: string;
}

/** Face recognition lecture attendance (teacher runs camera ticks). */
export interface FaceLecturePresenceRow {
  id: number;
  student: number;
  roll_number: string;
  full_name: string;
  recognized_seconds: number;
  finalized_present: boolean | null;
  finalized_ratio: number | null;
}

export interface FaceLectureSessionDetail {
  id: number;
  scheduled_class: number;
  camera: number | null;
  session_date: string;
  started_at: string;
  /** First successful face/manual tick — roster bar counts from here when set. */
  attendance_eligible_started_at?: string | null;
  last_attendance_tick_at?: string | null;
  idle_seconds_excluded?: number;
  ended_at: string | null;
  status: "active" | "finalized" | "cancelled";
  threshold_ratio: number;
  planned_duration_seconds: number;
  presences: FaceLecturePresenceRow[];
  summary: {
    subject: string;
    section_label: string;
    room_code: string;
    weekday: string;
    /** Django weekday: Monday=0 … Sunday=6 — matches `isSlotActive` / bell window. */
    day_of_week?: number;
    start_time: string;
    end_time: string;
    classroom_camera_name?: string;
    classroom_camera_source?: string;
  };
}

export interface StudentNotification {
  id: number;
  title: string;
  body: string;
  link: string;
  scheduled_class: number | null;
  read_at: string | null;
  created_at: string;
}

export interface RosterRow {
  id: number;
  roll_number: string;
  first_name: string;
  last_name: string;
  email: string;
}

/** Teacher unknown-face tagging search (may include students outside this section). */
export interface StudentTagSearchRow {
  id: number;
  roll_number: string;
  first_name: string;
  last_name: string;
  email: string;
  /** Absolute or `/media/...` URL from backend; optional for older APIs. */
  photo?: string | null;
  section_label: string | null;
  in_class_roster: boolean;
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
