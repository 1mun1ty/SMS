"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Camera as CameraIcon,
  Loader2,
  RadioTower,
  Smartphone,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { updateCamera } from "@/lib/cameras";
import type { Camera, CameraSourceType } from "@/lib/types";

interface Props {
  open: boolean;
  camera: Camera | null;
  onClose: () => void;
  onUpdated: (camera: Camera) => void;
}

const SOURCE_META: Record<
  CameraSourceType,
  { label: string; icon: React.ReactNode; placeholder: string }
> = {
  webcam: {
    label: "Browser Webcam",
    icon: <CameraIcon className="h-4 w-4" />,
    placeholder: "",
  },
  mjpeg: {
    label: "Mobile IP Camera (MJPEG)",
    icon: <Smartphone className="h-4 w-4" />,
    placeholder: "http://192.168.1.20:8080/video",
  },
  snapshot: {
    label: "Snapshot URL",
    icon: <Video className="h-4 w-4" />,
    placeholder: "http://192.168.1.20:8080/shot.jpg",
  },
  rtsp: {
    label: "Surveillance / CCTV (RTSP)",
    icon: <RadioTower className="h-4 w-4" />,
    placeholder: "rtsp://camera.local:554/stream1",
  },
};

export function EditCameraModal({ open, camera, onClose, onUpdated }: Props) {
  const [type, setType] = useState<CameraSourceType>("webcam");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [detectionEnabled, setDetectionEnabled] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (camera) {
      setType(camera.source_type);
      setName(camera.name);
      setLocation(camera.location ?? "");
      setUrl(camera.url ?? "");
      setUsername(camera.username ?? "");
      setPassword("");
      setIsActive(camera.is_active);
      setDetectionEnabled(camera.detection_enabled);
    }
  }, [camera]);

  if (!open || !camera) return null;

  const meta = SOURCE_META[type];
  const requiresUrl = type !== "webcam";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!camera) return;
    if (!name.trim()) {
      toast.error("Give the camera a name.");
      return;
    }
    if (requiresUrl && !url.trim()) {
      toast.error("URL is required for this source type.");
      return;
    }
    setSubmitting(true);
    try {
      const patch: Record<string, unknown> = {
        name: name.trim(),
        location: location.trim(),
        source_type: type,
        url: requiresUrl ? url.trim() : "",
        username: username.trim(),
        is_active: isActive,
        detection_enabled: detectionEnabled,
      };
      if (password) patch.password = password;
      const updated = await updateCamera(camera.id, patch);
      toast.success(`Updated "${updated.name}"`);
      onUpdated(updated);
      onClose();
    } catch (err) {
      const e = err as { response?: { data?: Record<string, string[]> } };
      const data = e?.response?.data;
      const msg = data
        ? Object.values(data).flat().join(" ")
        : "Failed to update camera.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={() => {
          if (!submitting) onClose();
        }}
      />
      <div className="absolute left-1/2 top-1/2 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 px-4">
        <form
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-2xl border border-gray-800 bg-gray-950 text-gray-100 shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-gray-800 px-6 py-4">
            <div>
              <h2 className="text-lg font-semibold">Edit camera</h2>
              <p className="text-xs text-gray-400">
                Update connection details for{" "}
                <span className="text-gray-200">{camera.name}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => !submitting && onClose()}
              className="rounded-full p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="space-y-4 p-6">
            <Field label="Source type" required>
              <div className="grid grid-cols-2 gap-2">
                {(
                  ["webcam", "mjpeg", "snapshot", "rtsp"] as CameraSourceType[]
                ).map((t) => {
                  const m = SOURCE_META[t];
                  const active = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        active
                          ? "border-brand-500 bg-brand-600/20 text-brand-200"
                          : "border-gray-800 bg-gray-900 text-gray-400 hover:border-gray-700"
                      }`}
                    >
                      <span
                        className={
                          active ? "text-brand-300" : "text-gray-500"
                        }
                      >
                        {m.icon}
                      </span>
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="Camera name" required>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-dark"
                autoFocus
              />
            </Field>

            <Field label="Location" hint="Where is the camera physically?">
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Block A • Computer Lab 3"
                className="input-dark"
              />
            </Field>

            {requiresUrl && (
              <Field label="Stream URL" required>
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={meta.placeholder}
                  className="input-dark font-mono text-sm"
                />
              </Field>
            )}

            {requiresUrl && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Username" hint="Optional">
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="input-dark"
                    autoComplete="off"
                  />
                </Field>
                <Field
                  label="Password"
                  hint={camera.username ? "Leave blank to keep" : "Optional"}
                >
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={camera.username ? "••••••••" : ""}
                    className="input-dark"
                    autoComplete="new-password"
                  />
                </Field>
              </div>
            )}

            {requiresUrl && (type === "mjpeg" || type === "snapshot") && (
              <p className="rounded-lg border border-gray-700/50 bg-gray-900/40 p-2.5 text-xs text-gray-400">
                If your app (e.g. IP Webcam) asks for a login, enter the same
                username and password here. The live tile loads through the server;
                the browser cannot sign in to the phone stream by itself.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Toggle
                label="Camera active"
                hint="Disable to hide from the live grid"
                checked={isActive}
                onChange={setIsActive}
              />
              <Toggle
                label="AI detection"
                hint="Detect people and faces on this stream"
                checked={detectionEnabled}
                onChange={setDetectionEnabled}
              />
            </div>

            {type === "rtsp" && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                RTSP is transcoded to HLS server-side via <code>ffmpeg</code>.
                Make sure FFmpeg is installed on the backend host.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-gray-800 pt-4">
              <button
                type="button"
                onClick={() => !submitting && onClose()}
                className="rounded-md px-4 py-2 text-sm text-gray-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
        {label}
        {required && <span className="ml-1 text-rose-400">*</span>}
        {hint && <span className="ml-2 normal-case text-gray-500">{hint}</span>}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
        checked
          ? "border-emerald-600/40 bg-emerald-600/10"
          : "border-gray-800 bg-gray-900"
      }`}
    >
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-gray-300">
          {label}
        </div>
        {hint && <div className="text-[10px] text-gray-500">{hint}</div>}
      </div>
      <div
        className={`relative h-5 w-9 rounded-full transition-colors ${
          checked ? "bg-emerald-500" : "bg-gray-700"
        }`}
      >
        <div
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
            checked ? "left-[18px]" : "left-0.5"
          }`}
        />
      </div>
    </button>
  );
}
