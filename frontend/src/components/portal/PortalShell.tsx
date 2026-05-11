"use client";

import { Sidebar } from "@/components/Sidebar";
import { AlternatePasswordModal } from "@/components/portal/AlternatePasswordModal";
import { ManualTagCreditProvider } from "@/components/portal/ManualTagCreditContext";
import { TeacherAttendanceOrchestrator } from "@/components/portal/TeacherAttendanceOrchestrator";
import { TeacherLiveSessionProvider } from "@/components/portal/TeacherLiveSessionContext";

/**
 * Teacher/student portal shell — matches admin chrome (SmsLogo sidebar +
 * nydrax canvas main) for a consistent console experience.
 */
export function PortalShell({ children }: { children: React.ReactNode }) {
  return (
    <TeacherLiveSessionProvider>
      <ManualTagCreditProvider>
        <div className="flex min-h-screen">
          <Sidebar />
          <main className="relative flex-1 overflow-x-auto bg-nydrax-canvas dark:bg-gray-950 p-6 sm:p-8">
            <AlternatePasswordModal />
            <TeacherAttendanceOrchestrator />
            {children}
          </main>
        </div>
      </ManualTagCreditProvider>
    </TeacherLiveSessionProvider>
  );
}
