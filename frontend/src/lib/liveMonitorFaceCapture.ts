/**
 * Snapshot the classroom feed tile marked for face-lecture uploads during Live Monitor.
 * @see CameraTile `faceAttendanceCapture`
 */

const SELECTOR = "[data-sms-face-attendance-capture='1']";

function blobFromCanvas(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82);
  });
}

export async function captureLiveMonitorAttendanceBlob(): Promise<Blob | null> {
  const video = document.querySelector<HTMLVideoElement>(`video${SELECTOR}`);
  if (video) {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    try {
      ctx.drawImage(video, 0, 0, w, h);
    } catch {
      return null;
    }
    return blobFromCanvas(canvas);
  }

  const img = document.querySelector<HTMLImageElement>(`img${SELECTOR}`);
  if (img) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    try {
      ctx.drawImage(img, 0, 0, w, h);
    } catch {
      return null;
    }
    return blobFromCanvas(canvas);
  }

  return null;
}
