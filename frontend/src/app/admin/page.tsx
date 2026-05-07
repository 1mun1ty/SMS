"use client";

import { useEffect } from "react";

/**
 * Staff-only entry: sends the browser to Django Admin on the API host.
 * Not linked from the public landing nav (students/teachers use Face login).
 */
export default function AdminEntryPage() {
  useEffect(() => {
    const base = (
      process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000"
    ).replace(/\/$/, "");
    window.location.replace(`${base}/admin/`);
  }, []);

  return (
    <main className="flex min-h-[40vh] flex-col items-center justify-center gap-3 bg-nydrax-canvas px-6 text-center">
      <p className="text-sm font-medium text-nydrax-ink">
        Opening Django admin…
      </p>
      <p className="max-w-sm text-xs text-nydrax-ink/55">
        If nothing happens, open your API URL +{" "}
        <code className="rounded bg-white px-1 py-0.5 text-nydrax-purple">
          /admin/
        </code>{" "}
        directly.
      </p>
    </main>
  );
}
