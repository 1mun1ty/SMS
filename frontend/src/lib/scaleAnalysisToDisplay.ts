/**
 * Map detection boxes from the server's frame size to the browser <img> / <video>
 * pixel space. OpenCV and the browser decoder can disagree (e.g. 640 vs 1280 wide),
 * which would otherwise draw boxes offset or outside the video.
 */

import type { AnalyzeImageResponse, BoundingBox } from "./types";

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function scaleAndClampBox(
  b: { x1: number; y1: number; x2: number; y2: number },
  sx: number,
  sy: number,
  dw: number,
  dh: number,
): { x1: number; y1: number; x2: number; y2: number } {
  let x1 = b.x1 * sx;
  let y1 = b.y1 * sy;
  let x2 = b.x2 * sx;
  let y2 = b.y2 * sy;
  const l = Math.min(x1, x2);
  const r = Math.max(x1, x2);
  const t = Math.min(y1, y2);
  const bot = Math.max(y1, y2);
  x1 = clamp(l, 0, dw);
  x2 = clamp(r, 0, dw);
  y1 = clamp(t, 0, dh);
  y2 = clamp(bot, 0, dh);
  if (x2 - x1 < 4) {
    const c = (x1 + x2) / 2;
    x1 = clamp(c - 2, 0, dw - 4);
    x2 = x1 + 4;
  }
  if (y2 - y1 < 4) {
    const c = (y1 + y2) / 2;
    y1 = clamp(c - 2, 0, dh - 4);
    y2 = y1 + 4;
  }
  return { x1, y1, x2, y2 };
}

export function scaleAnalysisToDisplay(
  data: AnalyzeImageResponse,
  serverW: number,
  serverH: number,
  displayW: number,
  displayH: number,
): AnalyzeImageResponse {
  if (
    serverW <= 0 ||
    serverH <= 0 ||
    displayW <= 0 ||
    displayH <= 0
  ) {
    return data;
  }
  if (
    Math.abs(serverW - displayW) < 1 &&
    Math.abs(serverH - displayH) < 1
  ) {
    return {
      ...data,
      frame_width: displayW,
      frame_height: displayH,
    };
  }

  const sx = displayW / serverW;
  const sy = displayH / serverH;

  return {
    ...data,
    frame_width: displayW,
    frame_height: displayH,
    bodies: data.bodies.map((b) => {
      const o = scaleAndClampBox(b, sx, sy, displayW, displayH);
      return { ...b, ...o, class_id: b.class_id };
    }),
    faces: data.faces.map((f) => {
      const o = scaleAndClampBox(f, sx, sy, displayW, displayH);
      return { ...f, ...o };
    }),
  };
}
