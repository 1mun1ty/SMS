from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("monitoring", "0002_detection_matched_user_camera_detection_camera_and_more"),
    ]

    operations = [
        migrations.CreateModel(
            name="UnknownIncident",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("snapshot", models.ImageField(blank=True, null=True, upload_to="monitoring/unknown/")),
                ("faces_count", models.PositiveIntegerField(default=0)),
                ("bodies_count", models.PositiveIntegerField(default=0)),
                ("analysis", models.JSONField(blank=True, default=dict)),
                ("camera", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="unknown_incidents", to="monitoring.camera")),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="unknown_incidents", to="accounts.user")),
            ],
            options={
                "ordering": ("-created_at",),
            },
        ),
        migrations.AddIndex(
            model_name="unknownincident",
            index=models.Index(fields=["camera", "-created_at"], name="monitoring__camera__created_at_desc"),
        ),
    ]

