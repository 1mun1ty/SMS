import { AuthGuard } from "@/components/AuthGuard";
import { AdminChrome } from "@/components/AdminChrome";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard allowedRoles={["admin"]} signInPath="/admin-login">
      <AdminChrome>{children}</AdminChrome>
    </AuthGuard>
  );
}
