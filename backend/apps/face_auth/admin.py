from django.contrib import admin

from .models import FaceEmbedding


@admin.register(FaceEmbedding)
class FaceEmbeddingAdmin(admin.ModelAdmin):
    list_display = ("user", "model_name", "quality_score", "created_at")
    search_fields = ("user__email", "user__username")
    list_filter = ("model_name",)
