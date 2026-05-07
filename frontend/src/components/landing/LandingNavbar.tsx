"use client";

import Link from "next/link";
import { ScanLine, UserPlus } from "lucide-react";
import { SmsLogo } from "./SmsLogo";

/** Order matches section flow on the page (hero → features → workflow → about). */
const NAV_LINKS = [
  { hash: "monitoring", label: "Monitoring" },
  { hash: "features", label: "Features" },
  { hash: "workflow", label: "Workflow" },
  { hash: "about", label: "About" },
] as const;

type LandingNavbarProps = {
  /** Use `/#section` links so anchors work from routes other than `/`. */
  anchorFromHome?: boolean;
};

export function LandingNavbar({ anchorFromHome = false }: LandingNavbarProps = {}) {
  const hrefPrefix = anchorFromHome ? "/#" : "#";
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-slate-950/75 shadow-[0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-xl">
      <div className="mx-auto flex h-[52px] max-w-6xl flex-nowrap items-center gap-2 px-4 sm:h-[56px] sm:gap-3 sm:px-6">
        <SmsLogo />

        <nav
          className="flex min-w-0 flex-1 items-center justify-center gap-0 overflow-x-auto whitespace-nowrap px-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:gap-0.5 sm:px-2 [&::-webkit-scrollbar]:hidden"
          aria-label="Primary"
        >
          {NAV_LINKS.map(({ hash, label }) => (
            <a
              key={hash}
              href={`${hrefPrefix}${hash}`}
              className="shrink-0 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nydrax-purple/45 sm:px-2.5 sm:text-[13px]"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/face-login"
            className="group btn whitespace-nowrap border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 shadow-none transition-colors hover:border-fuchsia-400/35 hover:bg-white/10 hover:text-white sm:px-3 sm:text-sm"
          >
            <ScanLine className="h-3.5 w-3.5 shrink-0 text-cyan-400/90 transition-colors group-hover:text-cyan-300 sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Face login</span>
            <span className="sm:hidden">Login</span>
          </Link>
          <Link
            href="/register-face"
            className="btn whitespace-nowrap bg-gradient-to-r from-nydrax-purple via-nydrax-pink to-nydrax-orange px-2.5 py-1.5 text-xs font-semibold text-white shadow-md ring-1 ring-black/5 transition-[box-shadow,transform] hover:text-white hover:shadow-[0_6px_22px_rgba(74,20,140,0.42)] hover:brightness-[0.96] active:brightness-[0.92] sm:px-3 sm:text-sm"
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0 text-white sm:h-4 sm:w-4" />
            <span className="hidden drop-shadow-sm sm:inline">Register face</span>
            <span className="sm:hidden drop-shadow-sm">Register</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
