"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { WebcamCapture } from "@/components/WebcamCapture";

interface Identity {
  kind: "student" | "teacher";
  identifier: string;
  display_name: string;
  department: string;
  is_face_enrolled: boolean;
}

type Stage = "id" | "capture" | "done";

const TARGET_SHOTS = 5;

export default function RegisterFacePage() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("id");
  const [identifier, setIdentifier] = useState("");
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loading, setLoading] = useState(false);

  async function verifyId(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) return;
    setLoading(true);
    try {
      const { data } = await api.post<Identity>("/auth/verify-identity/", {
        identifier: identifier.trim(),
      });
      if (data.is_face_enrolled) {
        toast.error(
          "A face has already been registered for this ID. Please log in with your face.",
        );
        return;
      }
      setIdentity(data);
      setStage("capture");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { detail?: string } } }).response?.data
          ?.detail ?? "Could not verify this ID.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function submitFaces(blobs: Blob[]) {
    if (!identity) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("identifier", identity.identifier);
      blobs.forEach((b, i) => fd.append("images", b, `face-${i + 1}.jpg`));

      const { data } = await api.post<{
        enrolled_count: number;
        skipped: string[];
      }>("/auth/register-face/", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      toast.success(`${data.enrolled_count} face samples enrolled`);
      if (data.skipped?.length) {
        toast.warning(`${data.skipped.length} image(s) had no face detected.`);
      }
      setStage("done");
    } catch (err) {
      const msg =
        (err as { response?: { data?: { detail?: string } } }).response?.data
          ?.detail ?? "Face registration failed.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to home
      </Link>

      <div className="mt-8">
        <h1 className="text-3xl font-bold">Register your face</h1>
        <p className="mt-2 text-gray-600 dark:text-gray-400">
          Link your face to your university roll number / employee ID so you
          can log in without a password.
        </p>
      </div>

      <ol className="mt-8 flex items-center gap-4 text-sm">
        <Step num={1} label="Verify ID" active={stage === "id"} done={stage !== "id"} />
        <div className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
        <Step
          num={2}
          label="Capture face"
          active={stage === "capture"}
          done={stage === "done"}
        />
        <div className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
        <Step num={3} label="Done" active={stage === "done"} done={stage === "done"} />
      </ol>

      {stage === "id" && (
        <form onSubmit={verifyId} className="mt-10 card max-w-md">
          <label className="label">Roll number / Employee ID</label>
          <input
            className="input uppercase"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. FA22-BSE-001 or FAC-CS-0001"
            autoFocus
            required
          />
          <p className="mt-2 text-xs text-gray-500">
            Your admin should have provided this ID when you were enrolled.
          </p>
          <button disabled={loading} className="btn-primary mt-6 w-full">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Continue
          </button>
        </form>
      )}

      {stage === "capture" && identity && (
        <div className="mt-10 card">
          <div className="mb-4 rounded-lg bg-brand-50 p-4 dark:bg-brand-950">
            <div className="text-xs font-semibold uppercase text-brand-700 dark:text-brand-200">
              Verified {identity.kind}
            </div>
            <div className="mt-1 text-lg font-semibold">
              {identity.display_name}
            </div>
            <div className="text-sm text-gray-600 dark:text-gray-400">
              <span className="font-mono">{identity.identifier}</span>
              {identity.department && ` • ${identity.department}`}
            </div>
          </div>

          <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
            Look straight at the camera. Capture <b>{TARGET_SHOTS}</b> photos
            from slightly different angles (front, slight left, slight right,
            slight up, slight down). Good lighting and no mask / glasses
            obstruction help accuracy.
          </p>

          <WebcamCapture
            mode="multi"
            autoStart
            targetCount={TARGET_SHOTS}
            onCaptureAll={submitFaces}
            overlayText="Fit your face inside the circle"
          />

          {loading && (
            <p className="mt-4 flex items-center gap-2 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Uploading &
              securing your enrollment…
            </p>
          )}
        </div>
      )}

      {stage === "done" && identity && (
        <div className="mt-10 card text-center">
          <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-500" />
          <h2 className="mt-4 text-xl font-bold">Face registered!</h2>
          <p className="mt-2 text-gray-600 dark:text-gray-400">
            <b>{identity.display_name}</b> ({identity.identifier}) — you can
            now log in with your face.
          </p>
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            After your first Face login, the portal will ask you to add a
            password so you can also sign in with your{" "}
            <span className="font-medium">email or username</span> on the{" "}
            <Link href="/portal-login" className="text-brand-600 hover:underline dark:text-brand-400">
              Portal sign-in
            </Link>{" "}
            page.
          </p>
          <button
            onClick={() => router.push("/face-login")}
            className="btn-primary mt-6"
          >
            Log in with face
          </button>
        </div>
      )}
    </main>
  );
}

function Step({
  num,
  label,
  active,
  done,
}: {
  num: number;
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={`grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${
          done
            ? "bg-emerald-500 text-white"
            : active
              ? "bg-brand-600 text-white"
              : "bg-gray-200 text-gray-500 dark:bg-gray-800"
        }`}
      >
        {done ? "✓" : num}
      </div>
      <span className={active || done ? "font-medium" : "text-gray-500"}>
        {label}
      </span>
    </div>
  );
}
