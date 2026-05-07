import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Camera,
  GraduationCap,
  Layers,
  LineChart,
  Lock,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";

type FeatureCard = {
  icon: LucideIcon;
  title: string;
  description: string;
  iconTint: string;
  iconBg: string;
  ring: string;
};

const FEATURE_CARDS: FeatureCard[] = [
  {
    icon: Camera,
    title: "Live detection",
    description:
      "Continuous face and person cues on streams so staff see who is present without manual roll calls.",
    iconTint: "text-sky-300",
    iconBg: "bg-sky-500/[0.12]",
    ring: "ring-sky-400/20",
  },
  {
    icon: ShieldCheck,
    title: "Biometric sign-in",
    description:
      "Face-verified access for students and faculty — fewer shared passwords and clearer accountability.",
    iconTint: "text-emerald-300",
    iconBg: "bg-emerald-500/[0.12]",
    ring: "ring-emerald-400/20",
  },
  {
    icon: LineChart,
    title: "Attendance intelligence",
    description:
      "Trends, session summaries, and exportable records aligned with how departments already report.",
    iconTint: "text-violet-300",
    iconBg: "bg-violet-500/[0.12]",
    ring: "ring-violet-400/20",
  },
  {
    icon: GraduationCap,
    title: "Scoped portals",
    description:
      "Admins, teachers, and students each land in a tailored workspace with permissions that match their role.",
    iconTint: "text-amber-300",
    iconBg: "bg-amber-500/[0.12]",
    ring: "ring-amber-400/25",
  },
];

type Highlight = { icon: LucideIcon; title: string; text: string };

const HIGHLIGHTS: Highlight[] = [
  {
    icon: Zap,
    title: "Operational tempo",
    text: "Inference aligned with live tiles so the UI stays responsive on typical campus hardware.",
  },
  {
    icon: Lock,
    title: "Access boundaries",
    text: "JWT-backed APIs and role-aware routes keep institutional data scoped correctly.",
  },
  {
    icon: Bell,
    title: "Awareness hooks",
    text: "Unknown faces and session signals surface where reviewers already work.",
  },
];

export function FeaturesSection() {
  return (
    <section
      id="features"
      className="rounded-[28px] bg-slate-950/55 p-6 shadow-[0_22px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.09] backdrop-blur-xl sm:p-10"
    >
      <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-8 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div className="max-w-2xl space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">
            Platform
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-[1.65rem]">
            Built for institutional monitoring &amp; attendance
          </h2>
          <p className="text-sm leading-relaxed text-slate-400 sm:text-[15px]">
            A coherent toolkit — detection, identity, analytics, and portals —
            so teams roll out one system instead of stitching fragile pieces
            together.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/[0.07]">
          <Layers className="h-4 w-4 text-fuchsia-300/90" aria-hidden />
          <span className="text-xs font-medium text-slate-300">
            Modular deployment
          </span>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:gap-5">
        {FEATURE_CARDS.map(
          ({ icon: Icon, title, description, iconTint, iconBg, ring }) => (
            <article
              key={title}
              className="group flex flex-col rounded-2xl border border-white/[0.06] bg-slate-900/35 p-5 shadow-sm ring-1 ring-white/[0.04] transition-colors hover:border-white/[0.10] hover:bg-slate-900/50"
            >
              <div
                className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${iconBg} ring-1 ${ring}`}
              >
                <Icon className={`h-[1.35rem] w-[1.35rem] ${iconTint}`} aria-hidden />
              </div>
              <h3 className="mt-4 text-[15px] font-semibold leading-snug text-white">
                {title}
              </h3>
              <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-400 sm:text-[13px]">
                {description}
              </p>
              <div className="mt-4 h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
            </article>
          ),
        )}
      </div>

      <div className="mt-10 rounded-2xl border border-white/[0.06] bg-gradient-to-br from-slate-900/80 via-slate-950/60 to-slate-900/40 p-5 ring-1 ring-white/[0.05] sm:p-6">
        <div className="flex flex-wrap items-center gap-2 gap-y-1 border-b border-white/[0.05] pb-4">
          <BarChart3 className="h-4 w-4 text-indigo-300/90" aria-hidden />
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Under the hood
          </span>
        </div>
        <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6">
          {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.05] ring-1 ring-white/[0.08]">
                <Icon className="h-4 w-4 text-slate-200/90" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-100">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-[13px]">
                  {text}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <Users className="h-3.5 w-3.5 text-slate-600" aria-hidden />
          <span>
            Suitable for computer labs, lecture halls, and admin checkpoints —
            scale cameras and policies to your policy framework.
          </span>
        </div>
      </div>
    </section>
  );
}
