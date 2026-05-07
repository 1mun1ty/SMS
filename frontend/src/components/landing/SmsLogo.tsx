"use client";

import Link from "next/link";

/**
 * Minimal nav wordmark: NYDRAX-tinted gradient + soft staggered fade-up on load.
 */
export function SmsLogo() {
  return (
    <Link
      href="/"
      aria-label="SMS Student Monitoring — Home"
      className="group flex shrink-0 items-center gap-2 rounded-md outline-none ring-offset-2 ring-offset-slate-950 transition-opacity duration-200 hover:opacity-[0.92] focus-visible:ring-2 focus-visible:ring-nydrax-purple/40 sm:gap-2.5"
    >
      <span className="sms-logo-reveal sms-logo-reveal-delay-0 inline-flex items-end tracking-tight">
        <span className="sms-logo-static text-[1.375rem] font-semibold leading-none tracking-[-0.03em] antialiased sm:text-[1.5rem]">
          SMS
        </span>
      </span>

      <span
        className="sms-logo-reveal sms-logo-reveal-delay-1 hidden h-7 w-px shrink-0 bg-gradient-to-b from-nydrax-purple/45 via-nydrax-pink/40 to-nydrax-orange/35 sm:block"
        aria-hidden
      />

      <span className="sms-logo-reveal sms-logo-reveal-delay-2 hidden flex-col gap-0 leading-none sm:flex">
        <span className="text-[0.56rem] font-semibold uppercase tracking-[0.18em] text-slate-500">
          Student
        </span>
        <span className="mt-0.5 text-[0.78rem] font-semibold tracking-wide text-slate-300 sm:text-[0.8125rem]">
          Monitoring
        </span>
      </span>
    </Link>
  );
}
