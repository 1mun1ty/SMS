import type { UnknownFace } from "@/components/monitoring/detectionTypes";

/**
 * How long we keep an unmatched-face slot on the UI after a missed frame / flicker.
 * Without this, empty ingest frames wipe the list and the teacher loses the tag form mid-flow.
 */
export const UNKNOWN_SLOT_HOLD_MS = 35_000;

/** Same window for roster/presence "unknown slot still counts" logic. */
export const UNKNOWN_SLOT_UI_MS = UNKNOWN_SLOT_HOLD_MS;

export function mergeUnknownFaceSlots(
  prev: UnknownFace[],
  current: UnknownFace[],
  now: number,
  holdMs: number = UNKNOWN_SLOT_HOLD_MS,
): UnknownFace[] {
  const byId = new Map<string, UnknownFace>();

  for (const u of current) {
    byId.set(u.id, { ...u, ghost: false });
  }

  for (const old of prev) {
    if (byId.has(old.id)) continue;
    if (now - old.last_seen <= holdMs) {
      byId.set(old.id, { ...old, ghost: true });
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => (a.slot_index ?? 0) - (b.slot_index ?? 0),
  );
}
