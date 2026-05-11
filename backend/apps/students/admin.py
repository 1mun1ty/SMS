from django.contrib import admin

from .models import Course, Section, Student


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    list_display = (
        "department",
        "program",
        "batch_year",
        "season",
        "semester",
        "label",
        "max_students",
    )
    list_filter = ("department", "program", "batch_year", "season", "semester")
    search_fields = ("department", "program", "label")


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "catalog_department", "teacher", "created_at")
    search_fields = ("code", "name", "catalog_department")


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
        "section",
    )
    search_fields = ("roll_number", "user__email", "user__first_name")
    list_filter = ("program", "department", "batch_year", "season", "semester")
