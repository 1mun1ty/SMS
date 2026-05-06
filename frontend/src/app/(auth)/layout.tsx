import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden bg-gradient-to-br from-brand-600 to-brand-800 lg:block">
        <div className="absolute inset-0 flex flex-col justify-between p-12 text-white">
          <Link href="/" className="flex items-center gap-2 text-xl font-bold">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 backdrop-blur">
              SM
            </span>
            Student Monitoring
          </Link>
          <div>
            <h2 className="text-3xl font-bold leading-tight">
              AI-powered attendance & monitoring
            </h2>
            <p className="mt-4 text-brand-100">
              Automatic face recognition, body detection, and analytics for
              modern classrooms.
            </p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center p-8">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
