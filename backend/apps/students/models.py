"""Student profile (extended user data)."""

from __future__ import annotations

from django.conf import settings
from django.db import models


class Section(models.Model):
    """
    Cohort slice: same department, program, batch, season, semester — multiple sections A/B/…
    with a soft capacity used when assigning students.
    """

    department = models.CharField(max_length=100)
    program = models.CharField(max_length=20)
    batch_year = models.PositiveSmallIntegerField()
    season = models.CharField(max_length=2)
    semester = models.PositiveSmallIntegerField()
    label = models.CharField(max_length=10)
    max_students = models.PositiveSmallIntegerField(default=40)

    class Meta:
        ordering = ("department", "program", "batch_year", "season", "semester", "label")
        unique_together = (
            (
                "department",
                "program",
                "batch_year",
                "season",
                "semester",
                "label",
            ),
        )

    def __str__(self) -> str:
        return f"{self.department} {self.program} {self.batch_year} {self.season} S{self.semester}-{self.label}"


class Course(models.Model):
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=150)
    catalog_department = models.CharField(
        max_length=120,
        blank=True,
        default="",
        help_text="Catalog / owning department label (optional).",
    )
    semester = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        help_text="Which semester of the program this course belongs to (1, 2, 3, …).",
    )
    description = models.TextField(blank=True)
    teacher = models.ForeignKey(
        "teachers.Teacher",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="courses_taught",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("code",)

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class Student(models.Model):
    """Extended profile for a user with role=student."""

    class Season(models.TextChoices):
        FALL = "FA", "Fall"
        SPRING = "SP", "Spring"
        SUMMER = "SU", "Summer"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_profile",
        limit_choices_to={"role": "student"},
    )
    roll_number = models.CharField(max_length=40, unique=True, db_index=True)
    department = models.CharField(max_length=100, blank=True)
    program = models.CharField(
        max_length=20,
        blank=True,
        help_text="e.g. BSE, BSCS, BSSE, BBA",
    )
    batch_year = models.PositiveSmallIntegerField(null=True, blank=True)
    season = models.CharField(
        max_length=2,
        choices=Season.choices,
        default=Season.FALL,
    )
    semester = models.PositiveSmallIntegerField(null=True, blank=True)
    section = models.ForeignKey(
        Section,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="students",
    )
    address = models.TextField(blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    guardian_name = models.CharField(max_length=150, blank=True)
    guardian_phone = models.CharField(max_length=20, blank=True)
    #: Present on some DBs (manual / external CMS sync); must have defaults for INSERTs.
    advisor_hold = models.BooleanField(default=False)
    fee_status = models.CharField(max_length=16, blank=True, default="")
    courses = models.ManyToManyField(Course, blank=True, related_name="students")
    photo = models.ImageField(upload_to="students/photos/", blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("roll_number",)

    def __str__(self) -> str:
        return f"{self.roll_number} - {self.user.get_full_name() or self.user.email}"

    @property
    def is_face_enrolled(self) -> bool:
        return self.user.face_embeddings.exists()

    def save(self, *args, **kwargs) -> None:
        # Extra safety for drifted SQLite schemas: NOT NULL columns without DB defaults.
        if self._state.adding:
            self.advisor_hold = bool(self.advisor_hold)
            if self.fee_status is None:
                self.fee_status = ""
        super().save(*args, **kwargs)


def generate_roll_number(
    season: str,
    batch_year: int,
    program: str,
) -> str:
    """
    Generate a university-style roll number.

    Format: `{SEASON}{YY}-{PROGRAM}-{NNN}`
    Example: `FA22-BSE-001`, `SP24-BSCS-015`.

    Increments the serial automatically based on existing students with
    the same prefix.
    """
    yy = f"{batch_year:04d}"[-2:]
    prefix = f"{season}{yy}-{program.upper()}-"
    last = (
        Student.objects.filter(roll_number__startswith=prefix)
        .order_by("-roll_number")
        .first()
    )
    next_serial = 1
    if last is not None:
        try:
            next_serial = int(last.roll_number.split("-")[-1]) + 1
        except (ValueError, IndexError):
            next_serial = Student.objects.filter(
                roll_number__startswith=prefix
            ).count() + 1
    return f"{prefix}{next_serial:03d}"
