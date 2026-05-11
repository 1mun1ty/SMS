"""Teacher-domain helpers (notifications, etc.)."""

from __future__ import annotations

from .models import TeachingAssignment


def notify_teacher_new_assignment(assignment: TeachingAssignment) -> None:
    """Portal notification so the teacher knows which course/section they teach."""
    from apps.scheduling.models import StudentNotification

    c = assignment.course
    s = assignment.section
    StudentNotification.objects.create(
        user=assignment.teacher.user,
        title="Courses you teach — new assignment",
        body=(
            f"You are assigned to teach {c.code} — {c.name} for Section {s.label} "
            f"({s.department} / {s.program}, batch {s.batch_year}, sem {s.semester}). "
            "Use Schedule → Schedule class and pick this course and section."
        ),
        link="/portal/classes/new",
    )


def notify_teacher_bulk_assignments(rows: list[TeachingAssignment]) -> None:
    """Single portal notification listing several new course/section pairs."""
    if not rows:
        return
    from apps.scheduling.models import StudentNotification

    teacher_user = rows[0].teacher.user
    lines: list[str] = []
    for r in rows:
        c, s = r.course, r.section
        lines.append(
            f"• {c.code} — {c.name} · Section {s.label} "
            f"({s.department}/{s.program}, {s.batch_year} {s.season} S{s.semester})",
        )
    StudentNotification.objects.create(
        user=teacher_user,
        title="Courses you teach — new assignments",
        body=(
            "You were assigned to teach the following (use Schedule → Schedule class):\n\n"
            + "\n".join(lines)
        ),
        link="/portal/classes/new",
    )
