from __future__ import annotations

from apps.students.models import Student

from .models import ScheduledClass, StudentNotification


def notify_section_students(scheduled_class: ScheduledClass) -> None:
    """Create portal notifications for every student in the scheduled class section."""
    body = (
        f"{scheduled_class.display_subject()} · "
        f"{scheduled_class.get_day_of_week_display()} "
        f"{scheduled_class.start_time.strftime('%H:%M')}–{scheduled_class.end_time.strftime('%H:%M')} · "
        f"Room {scheduled_class.room.code} · Section {scheduled_class.section.label}"
    )
    students = Student.objects.filter(section=scheduled_class.section).select_related(
        "user",
    )
    rows = [
        StudentNotification(
            user=st.user,
            title="New class scheduled",
            body=body,
            link="/portal/notifications",
            scheduled_class=scheduled_class,
        )
        for st in students
    ]
    if rows:
        StudentNotification.objects.bulk_create(rows)
