from django.contrib import admin

from .models import Teacher


@admin.register(Teacher)
class TeacherAdmin(admin.ModelAdmin):
    list_display = ("employee_id", "user", "department", "designation", "join_date")
    search_fields = ("employee_id", "user__email", "user__first_name")
    list_filter = ("department", "designation")
