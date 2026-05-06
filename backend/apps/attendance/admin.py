from django.contrib import admin

from .models import AttendanceRecord, AttendanceSession


@admin.register(AttendanceSession)
class AttendanceSessionAdmin(admin.ModelAdmin):
    list_display = ("course", "date", "start_time", "end_time", "teacher")
    list_filter = ("course", "date", "teacher")
    search_fields = ("course__code", "course__name")


@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(admin.ModelAdmin):
    list_display = ("student", "session", "status", "confidence", "marked_at")
    list_filter = ("status", "session__course")
    search_fields = ("student__roll_number",)
