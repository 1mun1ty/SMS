import Link from "next/link";
import { ScanLine, UserPlus } from "lucide-react";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { LandingAbout } from "@/components/landing/LandingAbout";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { WorkflowSection } from "@/components/landing/WorkflowSection";
import { HeroLivePreview } from "@/components/landing/HeroLivePreview";

export default function HomePage() {
  return (
    <main className="landing-page-bg min-h-screen text-slate-100">
      <LandingNavbar />

      <div className="mx-auto max-w-6xl space-y-10 px-4 pb-16 pt-4 sm:space-y-14 sm:px-6 sm:pb-24 sm:pt-6">
        <section
          id="monitoring"
          className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-nydrax-purple via-[#522089] to-nydrax-pink px-6 py-9 text-white shadow-[0_28px_90px_rgba(0,0,0,0.45)] sm:px-10 sm:py-12 lg:px-12 lg:py-14"
        >
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.95fr)] lg:gap-14">
            <div className="space-y-5 lg:max-w-xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">
                Secure · Real-time · Institution-ready
              </p>
              <h1 className="text-[1.75rem] font-semibold leading-[1.12] tracking-tight text-white sm:text-4xl lg:text-[2.375rem]">
                Attendance &amp; monitoring in real time
              </h1>
              <p className="text-sm leading-relaxed text-white/72 sm:text-[15px]">
                Face-aware portals, live sessions, and clear reporting — built
                for schools and universities.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/face-login"
                  className="btn rounded-xl border border-white/20 bg-white px-4 py-2.5 text-sm font-semibold text-nydrax-ink shadow-sm transition-colors hover:bg-white/95"
                >
                  <ScanLine className="h-4 w-4 text-cyan-500" aria-hidden />
                  Face login
                </Link>
                <Link
                  href="/register-face"
                  className="btn rounded-xl border border-white/18 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/16"
                >
                  <UserPlus className="h-4 w-4 opacity-90" aria-hidden />
                  Register face
                </Link>
              </div>
            </div>

            <HeroLivePreview />
          </div>
        </section>

        <FeaturesSection />

        <WorkflowSection />

        <LandingAbout />
      </div>
    </main>
  );
}
