import type { AnalyzeImageResponse } from "@/lib/types";
import type { SmoothTracker } from "./smoothTracker";

/**
 * Draw the smoothed tracker state onto a canvas.
 *
 * Unlike `drawDetections` (which renders one snapshot of raw boxes),
 * this consumes a `SmoothTracker` and respects each track's interpolated
 * position + alpha, producing the gliding-box look of real surveillance
 * software.
 */
export function drawTracker(
  canvas: HTMLCanvasElement,
  tracker: SmoothTracker,
  naturalWidth: number,
  naturalHeight: number,
  now: number = performance.now(),
): void {
  if (!naturalWidth || !naturalHeight) return;

  // IMPORTANT:
  // The feed uses `object-contain`, which means the visible video/image may be
  // letterboxed inside the tile. A canvas does not honor `object-fit`, so we
  // must render into the *displayed* (CSS) size and apply our own contain
  // transform (scale + offset) from natural pixels → screen pixels.
  const cssW = canvas.clientWidth || 0;
  const cssH = canvas.clientHeight || 0;
  if (!cssW || !cssH) return;
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  const pxW = Math.round(cssW * dpr);
  const pxH = Math.round(cssH * dpr);
  if (canvas.width !== pxW) canvas.width = pxW;
  if (canvas.height !== pxH) canvas.height = pxH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Scale everything into CSS pixels.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.clearRect(0, 0, cssW, cssH);

  const scale = Math.min(cssW / naturalWidth, cssH / naturalHeight);
  const visW = naturalWidth * scale;
  const visH = naturalHeight * scale;
  const offX = (cssW - visW) / 2;
  const offY = (cssH - visH) / 2;

  const tracks = tracker.snapshot(now);

  for (const t of tracks) {
    if (t.alpha <= 0) continue;
    const { x1, y1, x2, y2 } = t.display;
    const sx1 = offX + x1 * scale;
    const sy1 = offY + y1 * scale;
    const sx2 = offX + x2 * scale;
    const sy2 = offY + y2 * scale;
    const w = sx2 - sx1;
    const h = sy2 - sy1;

    if (t.kind === "body") {
      ctx.setLineDash([5, 4]);
      ctx.fillStyle = withAlpha("rgba(255, 179, 0, 0.08)", t.alpha);
      ctx.fillRect(sx1, sy1, w, h);
      ctx.lineWidth = 2;
      ctx.strokeStyle = withAlpha("#FFB300", t.alpha);
      ctx.strokeRect(sx1, sy1, w, h);
      ctx.setLineDash([]);
      continue;
    }

    // ----- face: enrolled = subtle green (no alert overlay); unknown = red -----
    const matched = !!t.user;
    const m = t.match;
    const info = t.user;
    const pct = m ? Math.round(m.score * 100) : 0;

    if (matched && info) {
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = withAlpha("#00E676", t.alpha);
      ctx.strokeRect(sx1, sy1, w, h);

      const labelText = `✓ ${info.display_name}`;
      const labelSize = clampPx(visW / 120, 10, 11);
      ctx.font = `600 ${labelSize}px system-ui, sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const padX = 6;
      const labelW = tw + padX * 2;
      const labelH = labelSize + 8;
      const lx = sx1;
      const ly = Math.max(0, sy1 - labelH);

      ctx.fillStyle = withAlpha("rgba(0, 230, 118, 0.85)", t.alpha);
      ctx.fillRect(lx, ly, labelW, labelH);
      ctx.fillStyle = withAlpha("#ffffff", t.alpha);
      ctx.textBaseline = "middle";
      ctx.fillText(labelText, lx + padX, ly + labelH / 2);
      continue;
    }

    const labelText = `Person ${pct}%`;
    ctx.fillStyle = withAlpha("rgba(255, 59, 59, 0.08)", t.alpha);
    ctx.fillRect(sx1, sy1, w, h);
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = withAlpha("#FF3B3B", t.alpha);
    ctx.strokeRect(sx1, sy1, w, h);

    const labelSize = clampPx(visW / 120, 10, 11);
    ctx.font = `600 ${labelSize}px system-ui, sans-serif`;
    const tw = ctx.measureText(labelText).width;
    const padX = 6;
    const labelW = tw + padX * 2;
    const labelH = labelSize + 8;
    const lx = sx1;
    const ly = Math.max(0, sy1 - labelH);

    ctx.fillStyle = withAlpha("rgba(255, 59, 59, 0.85)", t.alpha);
    ctx.fillRect(lx, ly, labelW, labelH);

    ctx.fillStyle = withAlpha("#ffffff", t.alpha);
    ctx.textBaseline = "middle";
    ctx.fillText(labelText, lx + padX, ly + labelH / 2);
  }
}

function clampPx(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function withAlpha(color: string, alpha: number): string {
  if (alpha >= 1) return color;
  if (color.startsWith("#")) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }
  if (color.startsWith("rgba(")) {
    return color.replace(
      /rgba\(([^,]+),([^,]+),([^,]+),([^)]+)\)/,
      (_m, r, g, b, a) =>
        `rgba(${r.trim()}, ${g.trim()}, ${b.trim()}, ${(parseFloat(a) * alpha).toFixed(3)})`,
    );
  }
  if (color.startsWith("rgb(")) {
    return color.replace(
      /rgb\(([^,]+),([^,]+),([^)]+)\)/,
      (_m, r, g, b) =>
        `rgba(${r.trim()}, ${g.trim()}, ${b.trim()}, ${alpha.toFixed(3)})`,
    );
  }
  return color;
}

/**
 * Draw the standard "HUD" overlay (corner-marked face boxes + dashed
 * body boxes + labels) onto a canvas matching the natural image size.
 */
export function drawDetections(
  canvas: HTMLCanvasElement,
  data: AnalyzeImageResponse,
  naturalWidth: number,
  naturalHeight: number,
): void {
  if (!naturalWidth || !naturalHeight) return;
  canvas.width = naturalWidth;
  canvas.height = naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = Math.max(2, canvas.width / 400);
  ctx.font = `${Math.max(14, canvas.width / 60)}px system-ui`;

  for (const b of data.bodies) {
    ctx.strokeStyle = "rgba(34, 197, 94, 0.85)";
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
  }
  ctx.setLineDash([]);

  for (let i = 0; i < data.faces.length; i++) {
    const f = data.faces[i];
    const m = data.matches[i];
    const matched = !!m?.user;
    const color = matched ? "#3a5dff" : "#f59e0b";

    ctx.strokeStyle = color;
    ctx.strokeRect(f.x1, f.y1, f.x2 - f.x1, f.y2 - f.y1);

    const corner = Math.min(20, (f.x2 - f.x1) / 4);
    ctx.lineWidth = Math.max(3, canvas.width / 300);
    const drawCorner = (cx: number, cy: number, dx: number, dy: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + dx * corner, cy);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy + dy * corner);
      ctx.stroke();
    };
    drawCorner(f.x1, f.y1, 1, 1);
    drawCorner(f.x2, f.y1, -1, 1);
    drawCorner(f.x1, f.y2, 1, -1);
    drawCorner(f.x2, f.y2, -1, -1);
    ctx.lineWidth = Math.max(2, canvas.width / 400);

    const info = m?.user;
    const primary = info?.display_name ?? "Unknown";
    const secondary = info?.identifier
      ? `${info.identifier}${m ? ` • ${(m.score * 100).toFixed(0)}%` : ""}`
      : m
        ? `match ${(m.score * 100).toFixed(0)}%`
        : "not enrolled";

    const padding = 6;
    const labelW =
      Math.max(
        ctx.measureText(primary).width,
        ctx.measureText(secondary).width,
      ) + padding * 2;
    const labelH = Math.max(44, canvas.width / 22);
    const lx = f.x1;
    const ly = Math.max(0, f.y1 - labelH);

    ctx.fillStyle = color;
    ctx.fillRect(lx, ly, labelW, labelH);

    ctx.fillStyle = "white";
    ctx.font = `bold ${Math.max(14, canvas.width / 62)}px system-ui`;
    ctx.fillText(primary, lx + padding, ly + labelH * 0.44);
    ctx.font = `${Math.max(11, canvas.width / 80)}px system-ui`;
    ctx.fillText(secondary, lx + padding, ly + labelH * 0.82);
  }
}

export function clearCanvas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

export function cropFace(
  source: HTMLVideoElement | HTMLImageElement,
  bbox: { x1: number; y1: number; x2: number; y2: number },
): string {
  try {
    const w = bbox.x2 - bbox.x1;
    const h = bbox.y2 - bbox.y1;
    const out = document.createElement("canvas");
    out.width = Math.max(48, Math.min(160, w));
    out.height = (out.width * h) / w;
    const ctx = out.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(source, bbox.x1, bbox.y1, w, h, 0, 0, out.width, out.height);
    return out.toDataURL("image/jpeg", 0.8);
  } catch {
    return "";
  }
}
