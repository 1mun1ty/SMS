import Link from "next/link";
import {
  ScanFace,
  Camera,
  ShieldCheck,
  LineChart,
  UserPlus,
  GraduationCap,
} from "lucide-react";

const features = [
  {
    icon: Camera,
    title: "Real-time Face + Body Detection",
    desc: "YOLOv8 + InsightFace ArcFace embeddings for accurate face recognition and person detection.",
  },
  {
    icon: ShieldCheck,
    title: "Face-based Login",
    desc: "Students and teachers log in with their face — no passwords to remember.",
  },
  {
    icon: LineChart,
    title: "Analytics & Reports",
    desc: "Attendance percentages, monitoring session stats, and per-student history at a glance.",
  },
  {
    icon: GraduationCap,
    title: "Role-based Portals",
    desc: "Separate dashboards for admin, teacher, and student — each with the right tools.",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#eef2ff] text-slate-900">
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 opacity-25 blur-3xl" />
          <div className="absolute -bottom-56 -left-40 h-[520px] w-[520px] rounded-full bg-gradient-to-tr from-indigo-500 to-fuchsia-500 opacity-20 blur-3xl" />
          <div className="absolute -bottom-72 -right-52 h-[560px] w-[560px] rounded-full bg-gradient-to-tr from-violet-500 to-indigo-700 opacity-20 blur-3xl" />
        </div>

        <div className="mx-auto max-w-6xl px-6 pt-10">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xl font-bold tracking-tight">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white shadow-sm">
                SM
              </span>
              Student Monitoring
            </div>

            <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
              <a href="#features" className="hover:text-slate-900">
                Features
              </a>
              <a href="#solutions" className="hover:text-slate-900">
                Solutions
              </a>
              <a href="#pricing" className="hover:text-slate-900">
                Pricing
              </a>
              <a href="#about" className="hover:text-slate-900">
                About
              </a>
            </nav>

            <div className="hidden items-center gap-3 md:flex">
              <Link
                href="/face-login"
                className="btn bg-white/70 text-slate-800 shadow-sm hover:bg-white"
              >
                <ScanFace className="h-4 w-4" /> Student / Teacher Login
              </Link>
              <Link
                href="/register-face"
                className="btn bg-gradient-to-r from-indigo-600 to-fuchsia-500 text-white shadow-sm hover:from-indigo-700 hover:to-fuchsia-600"
              >
                <UserPlus className="h-4 w-4" /> Register Face
              </Link>
            </div>
          </header>

          <section className="relative mt-10 rounded-[28px] bg-gradient-to-r from-indigo-900 via-indigo-800 to-fuchsia-800 px-8 py-12 text-white shadow-[0_30px_120px_rgba(2,6,23,0.25)] sm:px-12 sm:py-14">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
              <div>
                <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90 ring-1 ring-white/15">
                  YOLOv8 + InsightFace ArcFace
                </span>
                <h1 className="mt-6 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
                  Unlock Your Team&apos;s
                  <br />
                  Full Potential
                </h1>
                <p className="mt-5 max-w-xl text-sm leading-7 text-white/75 sm:text-base">
                  Seamless attendance, real-time monitoring, and insightful
                  analytics — powered by face recognition and modern detection
                  models.
                </p>

                <div className="mt-7 flex flex-wrap gap-3">
                  <Link
                    href="/face-login"
                    className="btn bg-white/95 text-slate-900 shadow-sm hover:bg-white"
                  >
                    <ScanFace className="h-4 w-4" /> Student / Teacher Login
                  </Link>
                  <Link
                    href="/register-face"
                    className="btn bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/15"
                  >
                    <UserPlus className="h-4 w-4" /> Register Face
                  </Link>
                </div>
              </div>

              <HeroMock />
            </div>
          </section>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-6 pb-16 pt-10">
        <section
          id="features"
          className="mt-10 rounded-[28px] bg-white/70 p-6 shadow-[0_22px_70px_rgba(2,6,23,0.10)] ring-1 ring-slate-200/70 backdrop-blur sm:p-8"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <FloatingCard
              title="Why Choose SM?"
              items={[
                { label: "Accurate recognition", value: "ArcFace embeddings" },
                { label: "Live monitoring", value: "YOLOv8 detection" },
                { label: "Secure access", value: "Role-based portals" },
              ]}
            />
            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/70">
              <div className="text-sm font-semibold text-slate-900">
                Features
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {features.map(({ icon: Icon, title }) => (
                  <div
                    key={title}
                    className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/60"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white shadow-sm">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="text-xs font-medium text-slate-700">
                      {title}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center justify-center gap-2">
                <Dot active />
                <Dot />
                <Dot />
                <Dot />
              </div>
            </div>
            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/70">
              <div className="text-sm font-semibold text-slate-900">
                Trusted by departments
              </div>
              <p className="mt-2 text-xs leading-6 text-slate-600">
                Designed for admin teams, teachers, and students — with clear
                workflows and reliable reporting.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {[
                  "Innovate",
                  "Quick Start",
                  "Secure Access",
                  "Smart Alerts",
                  "Live Sessions",
                  "Easy Exports",
                ].map((label) => (
                  <div
                    key={label}
                    className="rounded-xl bg-white p-3 text-center text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/70"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-gradient-to-r from-indigo-600 to-fuchsia-500" />
                      {label}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center justify-end gap-2">
                <Dot />
                <Dot />
                <Dot active />
              </div>
            </div>
          </div>
        </section>

        <section
          id="solutions"
          className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2"
        >
          <div className="rounded-[28px] bg-white/70 p-8 shadow-[0_22px_70px_rgba(2,6,23,0.10)] ring-1 ring-slate-200/70 backdrop-blur">
            <div className="text-sm font-semibold text-slate-900">
              How it works
            </div>
            <ol className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Step
                num="1"
                title="Create account"
                desc="Get your roll/employee ID from your institution."
              />
              <Step
                num="2"
                title="Register face"
                desc="Capture a few images to build embeddings."
              />
              <Step
                num="3"
                title="Login & use"
                desc="Sign in with your face and access your portal."
              />
            </ol>
          </div>

          <div className="rounded-[28px] bg-gradient-to-br from-indigo-900 via-indigo-800 to-fuchsia-800 p-8 text-white shadow-[0_30px_120px_rgba(2,6,23,0.22)]">
            <div className="text-sm font-semibold text-white/90">
              Ready to revolutionize your workflow?
            </div>
            <p className="mt-3 max-w-md text-sm leading-7 text-white/75">
              Start with face login, then expand to attendance, monitoring
              sessions, incident tracking, and analytics.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/face-login"
                className="btn bg-white/95 text-slate-900 shadow-sm hover:bg-white"
              >
                Start Your Free Trial
              </Link>
              <Link
                href="/portal"
                className="btn bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/15"
              >
                See Demo
              </Link>
            </div>
          </div>
        </section>

        <section
          id="pricing"
          className="mt-10 rounded-[28px] bg-white/70 p-8 shadow-[0_22px_70px_rgba(2,6,23,0.10)] ring-1 ring-slate-200/70 backdrop-blur"
        >
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Simple rollout
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Start with core features, add ML endpoints when needed.
              </p>
            </div>
            <Link
              href="/face-login"
              className="btn bg-gradient-to-r from-indigo-600 to-fuchsia-500 text-white shadow-sm hover:from-indigo-700 hover:to-fuchsia-600"
            >
              Student / Teacher Login
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              {
                title: "Core",
                desc: "Accounts, portals, attendance, and reports.",
              },
              {
                title: "Monitoring",
                desc: "Live sessions with incidents and history.",
              },
              {
                title: "ML Add-on",
                desc: "Inference endpoints for recognition & detection.",
              },
            ].map((c) => (
              <div
                key={c.title}
                className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/70"
              >
                <div className="text-sm font-semibold text-slate-900">
                  {c.title}
                </div>
                <div className="mt-2 text-sm leading-7 text-slate-600">
                  {c.desc}
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer
          id="about"
          className="mt-10 rounded-[28px] bg-white/70 px-8 py-10 shadow-[0_22px_70px_rgba(2,6,23,0.10)] ring-1 ring-slate-200/70 backdrop-blur"
        >
          <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
            <div className="md:col-span-1">
              <div className="flex items-center gap-2 text-lg font-bold">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white shadow-sm">
                  SM
                </span>
                Student Monitoring
              </div>
              <p className="mt-3 text-sm leading-7 text-slate-600">
                Face + body detection based student monitoring and attendance
                platform.
              </p>
            </div>
            <FooterCol
              title="Product"
              links={[
                { label: "Face Login", href: "/face-login" },
                { label: "Register Face", href: "/register-face" },
                { label: "Portal", href: "/portal" },
              ]}
            />
            <FooterCol
              title="Company"
              links={[
                { label: "Dashboard", href: "/dashboard" },
                { label: "Reports", href: "/dashboard/reports" },
                { label: "Monitoring", href: "/dashboard/monitoring" },
              ]}
            />
            <FooterCol
              title="Legal"
              links={[
                { label: "Docs (API)", href: "http://localhost:8000/api/docs/" },
              ]}
            />
          </div>
          <div className="mt-10 border-t border-slate-200/70 pt-6 text-center text-xs text-slate-500">
            © {new Date().getFullYear()} Student Monitoring System — FYP
          </div>
        </footer>
      </div>
    </main>
  );
}

function Step({
  num,
  title,
  desc,
}: {
  num: string;
  title: string;
  desc: string;
}) {
  return (
    <li className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
      <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white font-bold shadow-sm">
        {num}
      </div>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-2 text-xs leading-6 text-slate-600">{desc}</p>
    </li>
  );
}

function Dot({ active }: { active?: boolean }) {
  return (
    <span
      className={[
        "h-2 w-2 rounded-full",
        active
          ? "bg-gradient-to-r from-indigo-600 to-fuchsia-500"
          : "bg-slate-300",
      ].join(" ")}
    />
  );
}

function FloatingCard({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; value: string }>;
}) {
  return (
    <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/70">
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      <div className="mt-4 space-y-3">
        {items.map((it) => (
          <div
            key={it.label}
            className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/60"
          >
            <div className="text-xs font-medium text-slate-700">
              {it.label}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              {it.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function HeroMock() {
  return (
    <div className="relative">
      <div className="absolute -inset-8 rounded-[32px] bg-white/5 blur-xl" />
      <div className="relative rounded-[22px] bg-white/10 p-5 ring-1 ring-white/20 backdrop-blur">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-white/90">Live View</div>
          <div className="flex items-center gap-2 text-[10px] text-white/70">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            ONLINE
          </div>
        </div>

        <div className="mt-4 grid grid-cols-[1fr_110px] gap-3">
          <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-slate-900/40 to-slate-900/10 ring-1 ring-white/15">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.18),transparent_55%)]" />
            <div className="absolute bottom-3 left-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] text-white/80 ring-1 ring-white/15">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Live camera
            </div>
            <div className="absolute right-4 top-4 h-10 w-10 rounded-lg bg-white/10 ring-1 ring-white/15" />
            <div className="absolute right-4 top-[58px] h-10 w-10 rounded-lg bg-white/10 ring-1 ring-white/15" />
          </div>

          <div className="space-y-3">
            <MiniTile title="Alerts" value="2" tone="from-rose-400 to-fuchsia-400" />
            <MiniTile title="Present" value="34" tone="from-indigo-400 to-violet-400" />
            <MiniTile title="Sessions" value="5" tone="from-emerald-400 to-cyan-400" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {["Attendance", "Incidents", "Exports"].map((x) => (
            <div
              key={x}
              className="rounded-xl bg-white/10 px-3 py-3 text-center text-[11px] font-semibold text-white/85 ring-1 ring-white/15"
            >
              {x}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MiniTile({
  title,
  value,
  tone,
}: {
  title: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="rounded-xl bg-white/10 p-3 ring-1 ring-white/15">
      <div className="text-[10px] font-semibold text-white/70">{title}</div>
      <div className="mt-2 flex items-center justify-between">
        <div className="text-sm font-bold text-white">{value}</div>
        <div className={`h-6 w-6 rounded-lg bg-gradient-to-br ${tone} opacity-90`} />
      </div>
    </div>
  );
}

function FooterCol({
  title,
  links,
}: {
  title: string;
  links: Array<{ label: string; href: string }>;
}) {
  return (
    <div>
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      <ul className="mt-3 space-y-2 text-sm text-slate-600">
        {links.map((l) => (
          <li key={l.label}>
            <a className="hover:text-slate-900" href={l.href}>
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
