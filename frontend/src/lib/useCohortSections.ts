"use client";

import { useQuery } from "@tanstack/react-query";
import type { Section } from "@/lib/types";
import { fetchSectionsByCohort } from "@/lib/scheduling";

export function useCohortSections(params: {
  department: string;
  program: string;
  batchYear: number | "";
  season: string;
  semester: number | "";
  enabled?: boolean;
}) {
  const {
    department,
    program,
    batchYear,
    season,
    semester,
    enabled = true,
  } = params;

  const ready =
    enabled &&
    Boolean(department?.trim()) &&
    Boolean(program?.trim()) &&
    batchYear !== "" &&
    Boolean(season) &&
    semester !== "";

  return useQuery({
    queryKey: [
      "cohort-sections",
      department,
      program,
      batchYear,
      season,
      semester,
    ],
    queryFn: () =>
      fetchSectionsByCohort({
        department: department.trim(),
        program: program.trim(),
        batch_year: batchYear as number,
        season,
        semester: semester as number,
      }),
    enabled: ready,
  });
}

export function formatStudentSectionLine(s: Section | null | undefined): string {
  if (!s) return "Not assigned";
  return `Section ${s.label} · ${s.department} · ${s.program} · ${s.season} ${s.batch_year} · Sem ${s.semester}`;
}
