from django.contrib import admin

from .models import Course, Student


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "teacher", "created_at")
    search_fields = ("code", "name")


@admin.register(Student)
class StudentAdmin(admin.ModelAdmin):
    list_display = (
        "roll_number",
        "user",
        "program",
        "department",
        "batch_year",
        "season",
        "semester",
    )
    search_fields = ("roll_number", "user__email", "user__first_name")
    list_filter = ("program", "department", "batch_year", "season", "semester")
