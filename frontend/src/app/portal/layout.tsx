import { AuthGuard } from "@/components/AuthGuard";
import { PortalShell } from "@/components/portal/PortalShell";

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard allowedRoles={["student", "teacher"]}>
      <PortalShell>{children}</PortalShell>
    </AuthGuard>
  );
}
