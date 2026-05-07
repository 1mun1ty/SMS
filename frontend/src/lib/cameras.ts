import { api, getAccessToken } from "./api";
import type {
  AnalyzeImageResponse,
  Camera,
  CameraSourceType,
  CameraStreamInfo,
} from "./types";

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface CreateCameraInput {
  name: string;
  location?: string;
  source_type: CameraSourceType;
  url?: string;
  username?: string;
  password?: string;
  is_active?: boolean;
  detection_enabled?: boolean;
}

/**
 * Same-origin (backend) stream URL for MJPEG/snapshot tiles.
 * Browsers cannot apply IP Webcam Basic Auth on image elements reliably, and
 * do not send JWT headers — so the API proxies the stream using saved credentials.
 * Pass a short-lived access token in the query string.
 */
export function buildCameraPreviewUrl(
  cameraId: number,
  source: "mjpeg" | "snapshot",
  bust: number,
  snapshotTick: number,
): string | null {
  const token = getAccessToken();
  if (!token) return null;
  // Same-origin path so `<img src>` works from phones (see next.config rewrites).
  // IMPORTANT: No trailing slash here — Next dev server 308 redirects
  // `/api/backend/.../` → `/api/backend/...` and some browsers treat that as
  // a failed image load.
  const u = new URL(
    `/api/backend/monitoring/cameras/${cameraId}/camera-preview`,
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost",
  );
  u.searchParams.set("access", token);
  u.searchParams.set("_r", String(bust));
  u.searchParams.set("_ts", String(Date.now()));
  if (source === "snapshot") {
    u.searchParams.set("_t", String(snapshotTick));
  }
  return u.toString();
}

export async function listCameras(): Promise<Camera[]> {
  const { data } = await api.get<PaginatedResponse<Camera> | Camera[]>(
    "/monitoring/cameras/?ordering=name",
  );
  return Array.isArray(data) ? data : data.results;
}

export async function createCamera(input: CreateCameraInput): Promise<Camera> {
  const { data } = await api.post<Camera>("/monitoring/cameras/", input);
  return data;
}

export async function updateCamera(
  id: number,
  patch: Partial<CreateCameraInput>,
): Promise<Camera> {
  const { data } = await api.patch<Camera>(`/monitoring/cameras/${id}/`, patch);
  return data;
}

export async function deleteCamera(id: number): Promise<void> {
  await api.delete(`/monitoring/cameras/${id}/`);
}

export async function startCameraStream(id: number): Promise<CameraStreamInfo> {
  const { data } = await api.post<CameraStreamInfo>(
    `/monitoring/cameras/${id}/start-stream/`,
  );
  return data;
}

export async function stopCameraStream(id: number): Promise<CameraStreamInfo> {
  const { data } = await api.post<CameraStreamInfo>(
    `/monitoring/cameras/${id}/stop-stream/`,
  );
  return data;
}

export async function getCameraStreamStatus(
  id: number,
): Promise<CameraStreamInfo> {
  const { data } = await api.get<CameraStreamInfo>(
    `/monitoring/cameras/${id}/stream-status/`,
  );
  return data;
}

export async function heartbeatCamera(id: number): Promise<void> {
  try {
    await api.post(`/monitoring/cameras/${id}/heartbeat/`);
  } catch {
    /* heartbeat is best-effort */
  }
}

const ANALYZE_TIMEOUT_MS = 15_000;

/** Server-side capture + analyze for non-webcam cameras. */
export async function analyzeCameraFrame(
  id: number,
  options: { match_faces?: boolean; persist?: boolean } = {},
): Promise<AnalyzeImageResponse> {
  const fd = new FormData();
  fd.append("match_faces", String(options.match_faces ?? true));
  fd.append("persist", String(options.persist ?? true));
  const { data } = await api.post<AnalyzeImageResponse>(
    `/monitoring/cameras/${id}/analyze-frame/`,
    fd,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: ANALYZE_TIMEOUT_MS,
    },
  );
  return data;
}

/** Webcam path: client uploads a captured frame blob. */
export async function analyzeWebcamFrame(
  blob: Blob,
  options: { camera_id?: number; match_faces?: boolean; persist?: boolean } = {},
): Promise<AnalyzeImageResponse> {
  const fd = new FormData();
  fd.append("image", blob, "frame.jpg");
  fd.append("match_faces", String(options.match_faces ?? true));
  fd.append("persist", String(options.persist ?? true));
  if (options.camera_id) fd.append("camera", String(options.camera_id));
  const { data } = await api.post<AnalyzeImageResponse>(
    "/monitoring/analyze-image/",
    fd,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: ANALYZE_TIMEOUT_MS,
    },
  );
  return data;
}

/** First CPU inference loads YOLO + face weights — can exceed 60s on slower machines. */
const PREVIEW_ANALYZE_TIMEOUT_MS = 180_000;

/** Public landing hero: same ML pipeline, no auth, no persistence (rate-limited). */
export async function analyzeLandingPreviewFrame(
  blob: Blob,
): Promise<AnalyzeImageResponse> {
  const fd = new FormData();
  fd.append("image", blob, "preview.jpg");
  const { data } = await api.post<AnalyzeImageResponse>(
    "/monitoring/preview-analyze/",
    fd,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: PREVIEW_ANALYZE_TIMEOUT_MS,
    },
  );
  return data;
}

/** Helper: build URL for HLS / media — same host as the page when in the browser. */
export function absoluteMediaUrl(path: string): string {
  if (path.startsWith("http")) return path;
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window !== "undefined") {
    return `${window.location.origin}${p}`;
  }
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(
    /\/$/,
    "",
  );
  return `${base}${p}`;
}
