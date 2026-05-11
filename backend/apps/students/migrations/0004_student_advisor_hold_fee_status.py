# Align ORM with DB rows that include advisor_hold / fee_status (NOT NULL).

from django.db import migrations, models


def add_columns_if_missing(apps, schema_editor):
    connection = schema_editor.connection
    vendor = connection.vendor
    table = "students_student"

    with connection.cursor() as cursor:
        if vendor == "sqlite":
            cursor.execute(f'PRAGMA table_info("{table}")')
            existing = {row[1] for row in cursor.fetchall()}
        elif vendor == "postgresql":
            cursor.execute(
                """
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = %s
                """,
                [table],
            )
            existing = {row[0] for row in cursor.fetchall()}
        else:
            existing = set()

    stmts: list[str] = []
    if "advisor_hold" not in existing:
        if vendor == "sqlite":
            stmts.append(
                f'ALTER TABLE "{table}" ADD COLUMN advisor_hold bool NOT NULL DEFAULT 0'
            )
        elif vendor == "postgresql":
            stmts.append(
                f'ALTER TABLE "{table}" ADD COLUMN advisor_hold boolean NOT NULL DEFAULT false'
            )
    if "fee_status" not in existing:
        if vendor == "sqlite":
            stmts.append(
                f"ALTER TABLE \"{table}\" ADD COLUMN fee_status varchar(16) NOT NULL DEFAULT ''"
            )
        elif vendor == "postgresql":
            stmts.append(
                f"ALTER TABLE \"{table}\" ADD COLUMN fee_status varchar(16) NOT NULL DEFAULT ''"
            )

    if not stmts:
        return

    with connection.cursor() as cursor:
        for sql in stmts:
            cursor.execute(sql)


class Migration(migrations.Migration):

    dependencies = [
        ("students", "0003_course_catalog_department"),
    ]

    operations = [
        migrations.RunPython(
            add_columns_if_missing,
            migrations.RunPython.noop,
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.AddField(
                    model_name="student",
                    name="advisor_hold",
                    field=models.BooleanField(default=False),
                ),
                migrations.AddField(
                    model_name="student",
                    name="fee_status",
                    field=models.CharField(blank=True, default="", max_length=16),
                ),
            ],
            database_operations=[],
        ),
    ]
