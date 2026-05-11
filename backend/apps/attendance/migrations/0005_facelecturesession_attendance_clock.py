# Face lecture: smart attendance wall clock (first tick anchor + idle gaps)

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("attendance", "0004_alter_facelecturesession_threshold_ratio"),
    ]

    operations = [
        migrations.AddField(
            model_name="facelecturesession",
            name="attendance_eligible_started_at",
            field=models.DateTimeField(
                blank=True,
                help_text="Set on first successful face tick (after ML). Denominator uses time since here when set.",
                null=True,
            ),
        ),
        migrations.AddField(
            model_name="facelecturesession",
            name="last_attendance_tick_at",
            field=models.DateTimeField(
                blank=True,
                help_text="Last successful face or manual-credit tick, for idle-gap subtraction.",
                null=True,
            ),
        ),
        migrations.AddField(
            model_name="facelecturesession",
            name="idle_seconds_excluded",
            field=models.FloatField(
                default=0,
                help_text="Seconds trimmed from the attendance wall clock when ticks pause beyond the gap threshold.",
            ),
        ),
    ]
