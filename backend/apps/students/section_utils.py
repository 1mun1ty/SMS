"""Auto-assign students to cohort sections (capacity-based)."""

from __future__ import annotations

from .models import Section, Student

DEFAULT_SECTION_CAPACITY = 40


def _next_section_label(existing: list[str]) -> str:
    for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        if c not in existing:
            return c
    i = 1
    while True:
        cand = f"S{i}"
        if cand not in existing:
            return cand
        i += 1


def get_or_create_primary_section_for_cohort(
    department: str,
    program: str,
    batch_year: int,
    season: str,
    semester: int,
    *,
    max_students: int = DEFAULT_SECTION_CAPACITY,
) -> Section:
    """
    Return the first Section row for this cohort (by label), or create one if none exist.

    Used when scheduling a class before any students have been enrolled for the cohort.
    """
    dept = (department or "").strip()
    prog = (program or "").strip()
    sea = (season or "").strip()
    qs = Section.objects.filter(
        department=dept,
        program=prog,
        batch_year=batch_year,
        season=sea,
        semester=semester,
    ).order_by("label")
    existing = qs.first()
    if existing is not None:
        return existing
    labels = list(qs.values_list("label", flat=True))
    return Section.objects.create(
        department=dept,
        program=prog,
        batch_year=batch_year,
        season=sea,
        semester=semester,
        label=_next_section_label(labels),
        max_students=max_students,
    )


def section_matches_student(section: Section, student: Student) -> bool:
    """True if the section row matches the student's cohort dimensions."""
    dept = (student.department or "").strip()
    prog = (student.program or "").strip()
    return (
        (section.department or "").strip() == dept
        and (section.program or "").strip() == prog
        and section.batch_year == student.batch_year
        and section.season == student.season
        and section.semester == student.semester
    )


def assert_can_place_student_in_section(
    student: Student,
    section: Section,
    *,
    max_students: int = DEFAULT_SECTION_CAPACITY,
) -> None:
    """Raise ValueError if cohort mismatches or section is at capacity."""
    if not section_matches_student(section, student):
        raise ValueError("section_cohort_mismatch")
    cap = section.max_students or max_students
    others = Student.objects.filter(section=section).exclude(pk=student.pk).count()
    if others >= cap:
        raise ValueError("section_full")


def assign_student_to_section(
    student: Student,
    *,
    max_students: int = DEFAULT_SECTION_CAPACITY,
) -> None:
    """
    Place student in a section for their (department, program, batch_year, season, semester).
    Picks the first section with fewer than ``max_students`` students (excluding this student
    when counting others). Creates A, B, … sections as needed.
    """
    dept = (student.department or "").strip()
    prog = (student.program or "").strip()
    batch = student.batch_year
    season = student.season
    sem = student.semester

    if not dept or not prog or batch is None or sem is None:
        if student.section_id:
            student.section = None
            student.save(update_fields=["section"])
        return

    qs = Section.objects.filter(
        department=dept,
        program=prog,
        batch_year=batch,
        season=season,
        semester=sem,
    ).order_by("label")

    for sec in qs:
        others = Student.objects.filter(section=sec).exclude(pk=student.pk).count()
        if others < max_students:
            student.section = sec
            student.save(update_fields=["section"])
            return

    labels = list(qs.values_list("label", flat=True))
    sec = Section.objects.create(
        department=dept,
        program=prog,
        batch_year=batch,
        season=season,
        semester=sem,
        label=_next_section_label(labels),
        max_students=max_students,
    )
    student.section = sec
    student.save(update_fields=["section"])
