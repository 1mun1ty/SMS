import type { AnalyzeImageResponse, DetectedUserInfo } from "@/lib/types";

export interface TrackedUser {
  info: DetectedUserInfo;
  last_seen: number;
  detection_count: number;
  best_score: number;
  current_score: number;
  in_frame: boolean;
  last_camera_id: number | null;
  last_camera_name: string | null;
}

export interface UnknownFace {
  /** Stable within session: `uk-{cameraId}-{slotIndex}` (left→right). */
  id: string;
  slot_index?: number;
  last_seen: number;
  count: number;
  preview: string;
  camera_id: number | null;
  camera_name: string | null;
  /** Kept on screen briefly after a missed detection frame (see mergeUnknownFaceSlots). */
  ghost?: boolean;
}

export interface FrameAnalysis {
  cameraId: number | null;
  cameraName: string | null;
  data: AnalyzeImageResponse;
  /** Natural pixel size of the source image */
  naturalWidth: number;
  naturalHeight: number;
  /** ms latency of the analyze call */
  latencyMs: number;
}

export interface CameraTracker {
  /** Patch the global tracker with a new analysis result */
  ingest(frame: FrameAnalysis): void;
}
