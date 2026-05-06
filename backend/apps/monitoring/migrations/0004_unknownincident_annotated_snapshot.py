from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("monitoring", "0003_unknownincident"),
    ]

    operations = [
        migrations.AddField(
            model_name="unknownincident",
            name="annotated_snapshot",
            field=models.ImageField(blank=True, null=True, upload_to="monitoring/unknown/annotated/"),
        ),
    ]

