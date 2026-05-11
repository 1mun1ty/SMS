from django.contrib import admin

from .models import Teacher, TeachingAssignment


@admin.register(Teacher)
class TeacherAdmin(admin.ModelAdmin):
    list_display = ("employee_id", "user", "department", "designation", "join_date")
    search_fields = ("employee_id", "user__email", "user__first_name")
    list_filter = ("department", "designation")


@admin.register(TeachingAssignment)
class TeachingAssignmentAdmin(admin.ModelAdmin):
    list_display = (
        "teacher",
        "course",
        "section",
        "created_at",
    )
    list_filter = ("course", "section")
    search_fields = (
        "teacher__employee_id",
        "teacher__user__email",
        "course__code",
        "section__label",
    )
    autocomplete_fields = ("teacher", "course", "section")
    ordering = ("teacher", "course", "section")
