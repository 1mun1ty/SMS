# Generated manually for portal alternate-password flow

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="portal_password_configured",
            field=models.BooleanField(default=False),
        ),
    ]
