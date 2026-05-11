from django.contrib import admin

from .models import Room, ScheduledClass, StudentNotification


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "building", "capacity")
    search_fields = ("code", "name", "building")


@admin.register(ScheduledClass)
class ScheduledClassAdmin(admin.ModelAdmin):
    list_display = ("section", "room", "teacher", "day_of_week", "start_time", "end_time")
    list_filter = ("day_of_week",)
    raw_id_fields = ("section", "room", "teacher", "course")


@admin.register(StudentNotification)
class StudentNotificationAdmin(admin.ModelAdmin):
    list_display = ("user", "title", "read_at", "created_at")
    list_filter = ("read_at",)
    raw_id_fields = ("user", "scheduled_class")
