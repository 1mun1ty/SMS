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
  description: string;
  teacher: number | null;
  created_at: string;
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
