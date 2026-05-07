import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  LayoutDashboard,
  ScanFace,
  UserRoundPlus,
} from "lucide-react";

type WorkflowStep = {
  step: string;
  icon: LucideIcon;
  title: string;
  description: string;
  iconTint: string;
  iconBg: string;
  ring: string;
};

const STEPS: WorkflowStep[] = [
  {
    step: "01",
    icon: UserRoundPlus,
    title: "Provision accounts",
    description:
      "Admins onboard students and staff with institutional IDs so every login maps to the correct role.",
    iconTint: "text-sky-300",
    iconBg: "bg-sky-500/[0.12]",
    ring: "ring-sky-400/20",
  },
  {
    step: "02",
    icon: ScanFace,
    title: "Enroll faces",
    description:
      "Capture a short, guided photo set once — tuned for everyday cameras so verification stays reliable.",
    iconTint: "text-emerald-300",
    iconBg: "bg-emerald-500/[0.12]",
    ring: "ring-emerald-400/20",
  },
  {
    step: "03",
    icon: LayoutDashboard,
    title: "Authenticate & operate",
    description:
      "Sign in with biometrics, then use portals, attendance views, and monitoring according to policy.",
    iconTint: "text-violet-300",
    iconBg: "bg-violet-500/[0.12]",
    ring: "ring-violet-400/20",
  },
];

export function WorkflowSection() {
  return (
    <section id="workflow">
      <div className="rounded-[28px] bg-slate-950/55 p-6 shadow-[0_22px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.09] backdrop-blur-xl sm:p-10">
        <div className="border-b border-white/[0.06] pb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">
            Implementation
          </p>
          <h2 className="mt-3 max-w-2xl text-2xl font-semibold tracking-tight text-white sm:text-[1.65rem]">
            A straightforward path from rollout to daily use
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-[15px]">
            Three repeatable stages institutions can communicate to IT, faculty,
            and students — without bespoke training decks for each audience.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_minmax(300px,0.4fr)] lg:gap-10 xl:gap-12">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-600">
              Reference workflow
            </p>
            <ol className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-5">
              {STEPS.map((s) => (
                <li key={s.step}>
                  <article className="group flex h-full flex-col rounded-2xl border border-white/[0.06] bg-slate-900/35 p-5 ring-1 ring-white/[0.04] transition-colors hover:border-white/[0.10] hover:bg-slate-900/48">
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${s.iconBg} ring-1 ${s.ring}`}
                      >
                        <s.icon
                          className={`h-[1.35rem] w-[1.35rem] ${s.iconTint}`}
                          aria-hidden
                        />
                      </span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600">
                        {s.step}
                      </span>
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold leading-snug text-white">
                      {s.title}
                    </h3>
                    <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-400 sm:text-[13px]">
                      {s.description}
                    </p>
                  </article>
                </li>
              ))}
            </ol>
          </div>

          <aside className="flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-br from-nydrax-purple/95 via-[#5a1485]/98 to-nydrax-pink/90 p-6 text-white shadow-[0_24px_70px_rgba(0,0,0,0.35)] ring-1 ring-white/10 sm:p-7">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                Next step
              </p>
              <h3 className="mt-3 text-lg font-semibold leading-snug text-white">
                Pilot with one cohort or department
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-white/78">
                Validate face login and reporting with a bounded group before
                expanding cameras or retention policies campus-wide.
              </p>
            </div>
            <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link
                href="/face-login"
                className="btn inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition-colors hover:bg-white/95"
              >
                Face login
                <ArrowRight className="h-4 w-4 opacity-80" aria-hidden />
              </Link>
              <Link
                href="/register-face"
                className="btn inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/14"
              >
                Register face
                <ArrowRight className="h-4 w-4 opacity-70" aria-hidden />
              </Link>
              <Link
                href="/portal"
                className="btn inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-white/85 underline-offset-4 hover:text-white hover:underline"
              >
                Student portal
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
