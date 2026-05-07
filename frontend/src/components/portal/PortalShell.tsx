"use client";

import { Sidebar } from "@/components/Sidebar";
import { AlternatePasswordModal } from "@/components/portal/AlternatePasswordModal";

export function PortalShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-900">
      <Sidebar />
      <main className="relative flex-1 overflow-x-auto p-8">
        <AlternatePasswordModal />
        {children}
      </main>
    </div>
  );
}
