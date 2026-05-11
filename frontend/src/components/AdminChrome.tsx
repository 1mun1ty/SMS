"use client";

import { AdminSidebar } from "@/components/AdminSidebar";

/**
 * Admin shell: landing-aligned sidebar (SmsLogo + slate glass + nydrax accents),
 * light document column so existing `.card` / forms stay readable.
 */
export function AdminChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <AdminSidebar />
      <main className="relative flex-1 overflow-x-auto bg-nydrax-canvas dark:bg-gray-950 p-6 sm:p-8">
        {children}
      </main>
    </div>
  );
}
