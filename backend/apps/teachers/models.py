"""Teacher / faculty profile."""

from __future__ import annotations

from django.conf import settings
from django.db import models


class Teacher(models.Model):
    """Extended profile for a user with role=teacher."""

    class Designation(models.TextChoices):
        LECTURER = "lecturer", "Lecturer"
        ASSISTANT_PROF = "asst_prof", "Assistant Professor"
        ASSOCIATE_PROF = "assoc_prof", "Associate Professor"
        PROFESSOR = "professor", "Professor"
        HEAD_OF_DEPT = "hod", "Head of Department"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="teacher_profile",
        limit_choices_to={"role": "teacher"},
    )
    employee_id = models.CharField(max_length=40, unique=True, db_index=True)
    department = models.CharField(max_length=100, blank=True)
    designation = models.CharField(
        max_length=20,
        choices=Designation.choices,
        default=Designation.LECTURER,
    )
    qualification = models.CharField(max_length=150, blank=True)
    specialization = models.CharField(max_length=200, blank=True)
    join_date = models.DateField(null=True, blank=True)
    address = models.TextField(blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    photo = models.ImageField(upload_to="teachers/photos/", blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("employee_id",)

    def __str__(self) -> str:
        return f"{self.employee_id} - {self.user.get_full_name() or self.user.email}"

    @property
    def is_face_enrolled(self) -> bool:
        return self.user.face_embeddings.exists()


class TeachingAssignment(models.Model):
    """
    Admin-defined: this teacher delivers ``course`` to ``section``.

    Used for teacher reports and filters. When at least one row exists for a
    teacher, section lists for that course come from these rows (still merged
    with timetable sections for the same course).
    """

    teacher = models.ForeignKey(
        Teacher,
        on_delete=models.CASCADE,
        related_name="teaching_assignments",
    )
    course = models.ForeignKey(
        "students.Course",
        on_delete=models.CASCADE,
        related_name="teaching_assignments",
    )
    section = models.ForeignKey(
        "students.Section",
        on_delete=models.CASCADE,
        related_name="teaching_assignments",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("teacher_id", "course__code", "section__label")
        unique_together = (("teacher", "course", "section"),)

    def __str__(self) -> str:
        return f"{self.teacher_id}: {self.course.code} → Sec {self.section.label}"


def generate_employee_id(department: str) -> str:
    """
    Generate a faculty/employee ID.

    Format: `FAC-{DEPT}-{NNNN}`
    Example: `FAC-CS-0001`, `FAC-SE-0042`.
    """
    dept_code = (department or "GEN").upper().replace(" ", "")[:4]
    prefix = f"FAC-{dept_code}-"
    last = (
        Teacher.objects.filter(employee_id__startswith=prefix)
        .order_by("-employee_id")
        .first()
    )
    next_serial = 1
    if last is not None:
        try:
            next_serial = int(last.employee_id.split("-")[-1]) + 1
        except (ValueError, IndexError):
            next_serial = Teacher.objects.filter(
                employee_id__startswith=prefix
            ).count() + 1
    return f"{prefix}{next_serial:04d}"
