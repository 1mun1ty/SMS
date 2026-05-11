import { SmsLogo } from "./SmsLogo";

const docsBase = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000"
).replace(/\/$/, "");

function FooterCol({
  title,
  links,
}: {
  title: string;
  links: Array<{ label: string; href: string; external?: boolean }>;
}) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
        {title}
      </div>
      <ul className="mt-4 space-y-2.5 text-sm text-slate-400">
        {links.map((l) => (
          <li key={l.label}>
            <a
              className="transition-colors hover:text-slate-100"
              href={l.href}
              {...(l.external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LandingAbout() {
  return (
    <footer id="about">
      <div className="rounded-[28px] bg-slate-950/55 p-6 shadow-[0_22px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.09] backdrop-blur-xl sm:p-10">
        <div className="border-b border-white/[0.06] pb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">
            Overview
          </p>
          <h2 className="mt-3 max-w-2xl text-2xl font-semibold tracking-tight text-white sm:text-[1.65rem]">
            Attendance and monitoring, grounded in verifiable signals
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-[15px]">
            Student Monitoring System is a final-year project that brings together
            face-aware authentication, live observation tiles, and structured
            reporting for schools and universities. The goal is a coherent stack
            reviewers can trace end-to-end — from enrollment through daily
            operations — without overselling capabilities the models do not
            provide.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.6fr)] lg:gap-12">
          <div>
            <SmsLogo />
            <p className="mt-5 text-sm leading-relaxed text-slate-400">
              Use this portal to explore face login, registration, dashboards,
              and API documentation. Behaviour shown on the landing preview is
              illustrative and rate-limited for fair use.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 sm:gap-6">
            <FooterCol
              title="Product"
              links={[
                { label: "Face login", href: "/face-login" },
                { label: "Register face", href: "/register-face" },
                { label: "Student portal", href: "/portal" },
                { label: "Admin sign in", href: "/admin-login" },
              ]}
            />
            <FooterCol
              title="Platform"
              links={[
                { label: "Teacher portal", href: "/portal" },
                { label: "Reports", href: "/portal/reports" },
                { label: "Monitoring", href: "/portal/monitoring" },
              ]}
            />
            <FooterCol
              title="Developers"
              links={[
                {
                  label: "API docs",
                  href: `${docsBase}/api/docs/`,
                  external: true,
                },
              ]}
            />
          </div>
        </div>

        <div className="mt-10 border-t border-white/[0.06] pt-8 text-center text-xs leading-relaxed text-slate-500">
          © {new Date().getFullYear()} Student Monitoring System — capstone
          project (FYP). For demonstration and academic evaluation.
        </div>
      </div>
    </footer>
  );
}
