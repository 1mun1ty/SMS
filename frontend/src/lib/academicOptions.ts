/**
 * Shared academic dropdown values — aligned with admin student forms and scheduling.
 */

export const ACADEMIC_DEPARTMENTS = [
  "Software Engineering",
  "Computer Science",
  "Information Technology",
  "Business Administration",
  "Artificial Intelligence",
] as const;

export const ACADEMIC_PROGRAMS = [
  "BSE",
  "BSCS",
  "BSSE",
  "BSIT",
  "BBA",
  "BSAI",
] as const;

/**
 * Default program codes per department. Unknown/custom departments fall back to
 * the full {@link ACADEMIC_PROGRAMS} list. Merge with DB-backed values via
 * {@link programsForDepartment}.
 */
export const PROGRAM_CODES_BY_DEPARTMENT: Record<string, readonly string[]> = {
  "Software Engineering": ["BSE", "BSSE"],
  "Computer Science": ["BSCS"],
  "Information Technology": ["BSIT"],
  "Business Administration": ["BBA"],
  "Artificial Intelligence": ["BSAI"],
};

/**
 * Program dropdown options for a department: catalog defaults, optional distinct
 * programs from Section rows, and optional values to keep visible (e.g. current
 * selection while editing legacy rows).
 */
export function programsForDepartment(
  department: string,
  dbPrograms?: readonly string[] | undefined,
  ensureIncluded?: readonly string[] | undefined,
): string[] {
  const d = (department || "").trim();
  const canonical = PROGRAM_CODES_BY_DEPARTMENT[d];
  const base = canonical ? [...canonical] : [...ACADEMIC_PROGRAMS];
  const fromDb = [...(dbPrograms ?? [])]
    .map((p) => String(p).trim())
    .filter(Boolean);
  const pinned = [...(ensureIncluded ?? [])]
    .map((p) => String(p).trim())
    .filter(Boolean);
  return [...new Set([...base, ...fromDb, ...pinned])].sort((a, b) =>
    a.localeCompare(b),
  );
}

export const ACADEMIC_SEASONS: { value: "FA" | "SP" | "SU"; label: string }[] =
  [
    { value: "FA", label: "Fall (FA)" },
    { value: "SP", label: "Spring (SP)" },
    { value: "SU", label: "Summer (SU)" },
  ];

/** Recent + upcoming intake years for batch dropdowns */
export function academicBatchYears(): number[] {
  const y = new Date().getFullYear();
  const years: number[] = [];
  for (let i = y - 8; i <= y + 4; i++) years.push(i);
  return years.reverse();
}

export const ACADEMIC_SEMESTERS = Array.from({ length: 12 }, (_, i) => i + 1);
