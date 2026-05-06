"use client";

import { FormEvent, useState } from "react";
import {
  Camera as CameraIcon,
  Loader2,
  RadioTower,
  Smartphone,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createCamera } from "@/lib/cameras";
import type { Camera, CameraSourceType } from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (camera: Camera) => void;
}

interface SourceOption {
  id: CameraSourceType;
  label: string;
  description: string;
  icon: React.ReactNode;
  placeholder: string;
}

const SOURCES: SourceOption[] = [
  {
    id: "webcam",
    label: "Browser Webcam",
    description: "The laptop / device camera the admin is sitting in front of.",
    icon: <CameraIcon className="h-5 w-5" />,
    placeholder: "",
  },
  {
    id: "mjpeg",
    label: "Mobile IP Camera (MJPEG)",
    description: "Android / iOS phone running the IP Webcam app, sending an MJPEG feed.",
    icon: <Smartphone className="h-5 w-5" />,
    placeholder: "http://192.168.1.20:8080/video",
  },
  {
    id: "snapshot",
    label: "Snapshot URL",
    description: "Any HTTP endpoint that returns a fresh JPEG on every request.",
    icon: <Video className="h-5 w-5" />,
    placeholder: "http://192.168.1.20:8080/shot.jpg",
  },
  {
    id: "rtsp",
    label: "Surveillance / CCTV (RTSP)",
    description:
      "Standard IP CCTV camera. The server transcodes RTSP → HLS for the browser (FFmpeg required).",
    icon: <RadioTower className="h-5 w-5" />,
    placeholder: "rtsp://camera.local:554/stream1",
  },
];

export function AddCameraModal({ open, onClose, onCreated }: Props) {
  const [step, setStep] = useState<"type" | "details">("type");
  const [type, setType] = useState<CameraSourceType>("webcam");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const sourceMeta = SOURCES.find((s) => s.id === type)!;
  const requiresUrl = type !== "webcam";

  function reset() {
    setStep("type");
    setType("webcam");
    setName("");
    setLocation("");
    setUrl("");
    setUsername("");
    setPassword("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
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
      const camera = await createCamera({
        name: name.trim(),
        location: location.trim(),
        source_type: type,
        url: requiresUrl ? url.trim() : "",
        username: username.trim(),
        password,
      });
      toast.success(`Added camera "${camera.name}"`);
      onCreated(camera);
      reset();
      onClose();
    } catch (err) {
      const e = err as { response?: { data?: Record<string, string[]> } };
      const data = e?.response?.data;
      const msg = data
        ? Object.values(data).flat().join(" ")
        : "Failed to create camera.";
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
          if (!submitting) {
            reset();
            onClose();
          }
        }}
      />
      <div className="absolute left-1/2 top-1/2 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 px-4">
        <form
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-2xl border border-gray-800 bg-gray-950 text-gray-100 shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-gray-800 px-6 py-4">
            <div>
              <h2 className="text-lg font-semibold">Add a camera</h2>
              <p className="text-xs text-gray-400">
                {step === "type"
                  ? "Pick the type of source you're connecting."
                  : `${sourceMeta.label} • configure & save`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!submitting) {
                  reset();
                  onClose();
                }
              }}
              className="rounded-full p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {step === "type" ? (
            <div className="grid grid-cols-1 gap-3 p-6 sm:grid-cols-2">
              {SOURCES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setType(s.id);
                    setStep("details");
                  }}
                  className="flex h-full flex-col items-start gap-3 rounded-xl border border-gray-800 bg-gray-900 p-4 text-left transition-colors hover:border-brand-500 hover:bg-gray-800"
                >
                  <div className="grid h-10 w-10 place-items-center rounded-lg bg-brand-600/20 text-brand-300">
                    {s.icon}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{s.label}</h3>
                    <p className="mt-1 text-xs text-gray-400">{s.description}</p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-4 p-6">
              <Field label="Camera name" required>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Lab 3 — Front"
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
                    placeholder={sourceMeta.placeholder}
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
                  <Field label="Password" hint="Optional">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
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

              {type === "rtsp" && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                  RTSP is transcoded to HLS server-side via <code>ffmpeg</code>. Make sure
                  FFmpeg is installed on the backend host and reachable on PATH.
                </div>
              )}

              <div className="flex items-center justify-between border-t border-gray-800 pt-4">
                <button
                  type="button"
                  onClick={() => setStep("type")}
                  className="text-xs text-gray-400 hover:text-white"
                >
                  ← Back
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!submitting) {
                        reset();
                        onClose();
                      }
                    }}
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
                    Add camera
                  </button>
                </div>
              </div>
            </div>
          )}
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
