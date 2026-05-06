/**
 * Commercial-grade lightweight tracker.
 *
 * Design notes
 * ------------
 * The backend produces fresh detection results at about 12–15 Hz for IP
 * cameras. Without
 * extra work that would make boxes "teleport" 8-12 times per second.
 * To make it feel like a 60fps surveillance feed we layer:
 *
 *   1.  Multi-criteria assignment
 *       For every fresh detection we look for the existing track with
 *       the highest match score, where score combines IoU with the
 *       *predicted* target plus a center-distance fallback. This stops
 *       fast head turns or partial occlusions from spawning duplicate
 *       tracks.
 *
 *   2.  Tentative -> confirmed state machine
 *       Brand new tracks render only after they've been hit `MIN_HITS`
 *       times. Single-frame false positives never reach the screen.
 *
 *   3.  EMA target smoothing + display lerp
 *       The `target` is updated only when a new model result arrives. We
 *       do *not* extrapolate velocity at 60fps (that was drifting boxes
 *       off-screen for mobile streams). The `display` box lerps toward
 *       `target` every frame.
 *
 *   4.  Sticky + fade
 *       After the last fresh sighting we keep the box at full opacity
 *       for `STICKY_MS` then fade out over `FADE_MS`.
 */

import type {
  AnalyzeImageResponse,
  BoundingBox,
  DetectedUserInfo,
  FaceMatch,
} from "@/lib/types";

export type TrackKind = "body" | "face";

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Velocity {
  /** Pixels per millisecond on each axis of the bbox center. */
  vx: number;
  vy: number;
  /** Width / height growth in pixels per millisecond. */
  vw: number;
  vh: number;
}

export interface Track {
  id: number;
  kind: TrackKind;
  /** What we draw on the canvas this frame (lerp-smoothed). */
  display: Box;
  /** EMA-smoothed box; updated in `assign` when new detections arrive. */
  target: Box;
  velocity: Velocity;
  confidence: number;
  /** performance.now() of last fresh detection match. */
  lastSeenAt: number;
  /** performance.now() of last target update in `assign`. */
  lastUpdatedAt: number;
  /** Number of consecutive frames with a fresh detection. */
  hits: number;
  /** Number of consecutive frames where we lost it. */
  misses: number;
  confirmed: boolean;
  match: FaceMatch | null;
  user: DetectedUserInfo | null;
}

// ----------- Per-source profiles ----------------------------------------
// Webcam: client posts full frames at high rate & low jitter — we can
//   follow detections more tightly.
// Remote: MJPEG / snapshot / RTSP — server worker ~12–15Hz + noisier boxes;
//   use heavier EMA and gentler lerp so overlays glide like a CCTV NVR.

type ProfileT = {
  stickyMs: number;
  fadeMs: number;
  maxLostExtra: number;
  displayLerp: number;
  targetEma: number;
  iouMatch: number;
  centerDistFrac: number;
  velocityEma: number;
  maxVelPxPerMs: number;
};

const WEBCAM: ProfileT = {
  stickyMs: 1100,
  fadeMs: 500,
  maxLostExtra: 200,
  displayLerp: 0.32,
  targetEma: 0.55,
  iouMatch: 0.18,
  centerDistFrac: 0.42,
  velocityEma: 0.5,
  maxVelPxPerMs: 2.5,
};

const REMOTE: ProfileT = {
  stickyMs: 1400,
  fadeMs: 600,
  maxLostExtra: 200,
  // More responsive remote tracking (phones / RTSP).
  // Combined with per-frame velocity prediction this should feel "real-time"
  // instead of delayed behind the subject's face.
  displayLerp: 0.55,
  targetEma: 0.78,
  iouMatch: 0.1,
  centerDistFrac: 0.62,
  velocityEma: 0.85,
  maxVelPxPerMs: 5.0,
};

export type SmoothingProfile = "webcam" | "remote";
const MIN_HITS_TO_CONFIRM = 1; // 1 = show on first good frame. Raise to 2–3 to filter flicker.
// -----------------------------------------------------------------------

let nextId = 1;

interface RawDetection {
  box: Box;
  confidence: number;
  match?: FaceMatch | null;
}

export class SmoothTracker {
  private tracks: Track[] = [];
  private lastStepAt = performance.now();
  /** `performance.now` delta for frame-rate–aware display lerp. */
  private lastRafTime = 0;
  private p: ProfileT = { ...WEBCAM };
  /** When >0, all boxes are clamped so they never draw outside the video. */
  private clipW = 0;
  private clipH = 0;

  /**
   * Webcam uses tight tuning; phone / IP streams use a softer “NVR” profile
   * so boxes glide between the lower server-side update rate.
   */
  setProfile(id: SmoothingProfile) {
    this.p = id === "remote" ? { ...REMOTE } : { ...WEBCAM };
  }

  private maxLostMs() {
    return this.p.stickyMs + this.p.fadeMs + this.p.maxLostExtra;
  }

  /** Call when the canvas / video dimensions are known (or change). */
  setClipSize(w: number, h: number) {
    this.clipW = w > 0 ? w : 0;
    this.clipH = h > 0 ? h : 0;
  }

  /** Replace the live target boxes with a fresh detection result. */
  ingest(data: AnalyzeImageResponse, now: number = performance.now()): void {
    this.assign(
      "body",
      data.bodies.map((b: BoundingBox) => ({
        box: { x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 },
        confidence: b.confidence,
      })),
      now,
    );
    this.assign(
      "face",
      data.faces.map((f, i) => ({
        box: { x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2 },
        confidence: f.confidence,
        match: data.matches[i] ?? null,
      })),
      now,
    );
  }

  /**
   * Smooth the rendered box at 60fps. We do *not* move `target` here — only
   * the model (ingest) updates `target`. That avoids runaway velocity drift
   * that looked like boxes sliding out of the frame on phone streams.
   */
  step(now: number = performance.now()): void {
    this.lastStepAt = now;
    const dt =
      this.lastRafTime > 0
        ? Math.max(0, Math.min(48, now - this.lastRafTime))
        : 16.67;
    this.lastRafTime = now;
    // Lerp that stays consistent if raf drops to 30Hz or the tab throttles.
    const frameScale = Math.min(3, dt / 16.67);
    const tMove = 1 - (1 - this.p.displayLerp) ** frameScale;
    for (const tr of this.tracks) {
      // Low-risk motion prediction to reduce perceived "lag" between model updates.
      // We extrapolate from the most recent target update using a clamped velocity.
      const age = Math.max(0, Math.min(700, now - tr.lastUpdatedAt));
      const pred = applyVelocity(tr.target, tr.velocity, age);
      tr.display = lerpBox(tr.display, pred, tMove);
      if (this.clipW > 0 && this.clipH > 0) {
        tr.display = clampBoxToFrame(tr.display, this.clipW, this.clipH);
        tr.target = clampBoxToFrame(tr.target, this.clipW, this.clipH);
      }
    }
    const maxAge = this.maxLostMs();
    this.tracks = this.tracks.filter((tr) => now - tr.lastSeenAt < maxAge);
  }

  /** Render-ready snapshot with computed alpha; tentative tracks are hidden. */
  snapshot(now: number = performance.now()): Array<Track & { alpha: number }> {
    const out: Array<Track & { alpha: number }> = [];
    for (const t of this.tracks) {
      if (!t.confirmed) continue;
      const age = now - t.lastSeenAt;
      let alpha = 1;
      if (age > this.p.stickyMs) {
        alpha = Math.max(
          0,
          1 - (age - this.p.stickyMs) / this.p.fadeMs,
        );
      }
      if (alpha <= 0) continue;
      out.push(Object.assign({}, t, { alpha }));
    }
    return out;
  }

  clear(): void {
    this.tracks = [];
    this.clipW = 0;
    this.clipH = 0;
    this.lastRafTime = 0;
  }

  // -------------------------------------------------------------------

  private assign(kind: TrackKind, dets: RawDetection[], now: number): void {
    const sameKind = this.tracks.filter((t) => t.kind === kind);

    // Score every (track, detection) pair, then greedily pick the best
    // assignments. With typical scenes (1-5 subjects) this is essentially
    // optimal and avoids the cost of a real Hungarian solver.
    type Pair = { ti: number; di: number; score: number };
    const pairs: Pair[] = [];
    for (let ti = 0; ti < sameKind.length; ti++) {
      const t = sameKind[ti];
      for (let di = 0; di < dets.length; di++) {
        const d = dets[di];
        const score = this.matchScore(t.target, d.box);
        if (score > 0) pairs.push({ ti, di, score });
      }
    }
    pairs.sort((a, b) => b.score - a.score);

    const claimedTracks = new Set<number>();
    const claimedDets = new Set<number>();
    const matched: Array<{ track: Track; det: RawDetection }> = [];

    for (const p of pairs) {
      if (claimedTracks.has(p.ti) || claimedDets.has(p.di)) continue;
      claimedTracks.add(p.ti);
      claimedDets.add(p.di);
      matched.push({ track: sameKind[p.ti], det: dets[p.di] });
    }

    // Update matched tracks with EMA smoothing + velocity refresh.
    for (const { track, det } of matched) {
      const prevTarget = track.target;
      const prevUpdatedAt = track.lastUpdatedAt;
      const dt = Math.max(1, Math.min(2000, now - prevUpdatedAt));
      const p = this.p;
      let newTarget = lerpBox(prevTarget, det.box, p.targetEma);
      if (this.clipW > 0 && this.clipH > 0) {
        newTarget = clampBoxToFrame(newTarget, this.clipW, this.clipH);
      }

      // Per-axis velocity (px/ms) with light EMA; clamped against jitter.
      const vmax = p.maxVelPxPerMs;
      const vx = clamp(
        (centerX(newTarget) - centerX(prevTarget)) / dt,
        -vmax,
        vmax,
      );
      const vy = clamp(
        (centerY(newTarget) - centerY(prevTarget)) / dt,
        -vmax,
        vmax,
      );
      const vw = clamp(
        (width(newTarget) - width(prevTarget)) / dt,
        -vmax,
        vmax,
      );
      const vh = clamp(
        (height(newTarget) - height(prevTarget)) / dt,
        -vmax,
        vmax,
      );
      const vE = p.velocityEma;
      track.velocity = {
        vx: lerp1(track.velocity.vx, vx, vE),
        vy: lerp1(track.velocity.vy, vy, vE),
        vw: lerp1(track.velocity.vw, vw, vE),
        vh: lerp1(track.velocity.vh, vh, vE),
      };
      track.target = newTarget;
      track.lastUpdatedAt = now;
      track.lastSeenAt = now;
      track.confidence = det.confidence;
      track.hits += 1;
      track.misses = 0;
      if (!track.confirmed && track.hits >= MIN_HITS_TO_CONFIRM) {
        track.confirmed = true;
      }
      if (kind === "face") {
        track.match = det.match ?? null;
        track.user = det.match?.user ?? null;
      }
    }

    // Increment misses on the unmatched ones.
    for (let i = 0; i < sameKind.length; i++) {
      if (!claimedTracks.has(i)) {
        sameKind[i].misses += 1;
      }
    }

    // Spawn fresh tracks for the unclaimed detections.
    for (let di = 0; di < dets.length; di++) {
      if (claimedDets.has(di)) continue;
      const d = dets[di];
      const box0 =
        this.clipW > 0 && this.clipH > 0
          ? clampBoxToFrame(d.box, this.clipW, this.clipH)
          : d.box;
      this.tracks.push({
        id: nextId++,
        kind,
        display: { ...box0 },
        target: { ...box0 },
        velocity: { vx: 0, vy: 0, vw: 0, vh: 0 },
        confidence: d.confidence,
        lastSeenAt: now,
        lastUpdatedAt: now,
        hits: 1,
        misses: 0,
        confirmed: MIN_HITS_TO_CONFIRM <= 1,
        match: kind === "face" ? d.match ?? null : null,
        user: kind === "face" ? d.match?.user ?? null : null,
      });
    }
  }

  private matchScore(track: Box, det: Box): number {
    const iouTh = this.p.iouMatch;
    const centerFrac = this.p.centerDistFrac;
    const overlap = iou(track, det);
    if (overlap >= iouTh) {
      return overlap + 0.001;
    }
    const dx = centerX(track) - centerX(det);
    const dy = centerY(track) - centerY(det);
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ref = (diag(track) + diag(det)) / 2;
    if (ref <= 0) return 0;
    const norm = dist / ref;
    if (norm > centerFrac) return 0;
    return Math.max(0, iouTh * (1 - norm / centerFrac));
  }
}

// --------------------------- helpers --------------------------------

function centerX(b: Box): number {
  return (b.x1 + b.x2) / 2;
}
function centerY(b: Box): number {
  return (b.y1 + b.y2) / 2;
}
function width(b: Box): number {
  return b.x2 - b.x1;
}
function height(b: Box): number {
  return b.y2 - b.y1;
}
function diag(b: Box): number {
  const w = width(b);
  const h = height(b);
  return Math.sqrt(w * w + h * h);
}

function lerp1(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpBox(a: Box, b: Box, t: number): Box {
  return {
    x1: lerp1(a.x1, b.x1, t),
    y1: lerp1(a.y1, b.y1, t),
    x2: lerp1(a.x2, b.x2, t),
    y2: lerp1(a.y2, b.y2, t),
  };
}

function applyVelocity(b: Box, v: Velocity, dtMs: number): Box {
  const cx = centerX(b) + v.vx * dtMs;
  const cy = centerY(b) + v.vy * dtMs;
  const w = Math.max(4, width(b) + v.vw * dtMs);
  const h = Math.max(4, height(b) + v.vh * dtMs);
  return {
    x1: cx - w / 2,
    y1: cy - h / 2,
    x2: cx + w / 2,
    y2: cy + h / 2,
  };
}

/** Keep every corner inside the bitmap the canvas is drawn in. */
function clampBoxToFrame(b: Box, w: number, h: number): Box {
  let x1 = clamp(b.x1, 0, w);
  let y1 = clamp(b.y1, 0, h);
  let x2 = clamp(b.x2, 0, w);
  let y2 = clamp(b.y2, 0, h);
  if (x1 > x2) {
    const t = x1;
    x1 = x2;
    x2 = t;
  }
  if (y1 > y2) {
    const t = y1;
    y1 = y2;
    y2 = t;
  }
  if (x2 - x1 < 4) {
    const mid = (x1 + x2) / 2;
    x1 = clamp(mid - 2, 0, w - 4);
    x2 = x1 + 4;
  }
  if (y2 - y1 < 4) {
    const mid = (y1 + y2) / 2;
    y1 = clamp(mid - 2, 0, h - 4);
    y2 = y1 + 4;
  }
  return { x1, y1, x2, y2 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x1, b.x1);
  const y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2);
  const y2 = Math.min(a.y2, b.y2);
  const w = x2 - x1;
  const h = y2 - y1;
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  const areaA = (a.x2 - a.x1) * (a.y2 - a.y1);
  const areaB = (b.x2 - b.x1) * (b.y2 - b.y1);
  return inter / (areaA + areaB - inter);
}

