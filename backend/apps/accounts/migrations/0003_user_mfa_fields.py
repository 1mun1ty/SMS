# MFA columns: sync Django state with DB and add columns when missing.

from django.db import migrations, models


def add_mfa_columns_if_missing(apps, schema_editor):
    connection = schema_editor.connection
    vendor = connection.vendor
    table = "accounts_user"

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
    if "mfa_enabled" not in existing:
        if vendor == "sqlite":
            stmts.append(
                f'ALTER TABLE "{table}" ADD COLUMN mfa_enabled bool NOT NULL DEFAULT 0'
            )
        elif vendor == "postgresql":
            stmts.append(
                f'ALTER TABLE "{table}" ADD COLUMN mfa_enabled boolean NOT NULL DEFAULT false'
            )
    if "mfa_totp_secret" not in existing:
        if vendor == "sqlite":
            stmts.append(
                f"ALTER TABLE \"{table}\" ADD COLUMN mfa_totp_secret varchar(64) NOT NULL DEFAULT ''"
            )
        elif vendor == "postgresql":
            stmts.append(
                f"ALTER TABLE \"{table}\" ADD COLUMN mfa_totp_secret varchar(64) NOT NULL DEFAULT ''"
            )
    if "mfa_pending_secret" not in existing:
        if vendor == "sqlite":
            stmts.append(
                f"ALTER TABLE \"{table}\" ADD COLUMN mfa_pending_secret varchar(64) NOT NULL DEFAULT ''"
            )
        elif vendor == "postgresql":
            stmts.append(
                f"ALTER TABLE \"{table}\" ADD COLUMN mfa_pending_secret varchar(64) NOT NULL DEFAULT ''"
            )

    if not stmts:
        return

    with connection.cursor() as cursor:
        for sql in stmts:
            cursor.execute(sql)


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0002_user_portal_password_configured"),
    ]

    operations = [
        migrations.RunPython(
            add_mfa_columns_if_missing,
            migrations.RunPython.noop,
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.AddField(
                    model_name="user",
                    name="mfa_enabled",
                    field=models.BooleanField(default=False),
                ),
                migrations.AddField(
                    model_name="user",
                    name="mfa_totp_secret",
                    field=models.CharField(blank=True, default="", max_length=64),
                ),
                migrations.AddField(
                    model_name="user",
                    name="mfa_pending_secret",
                    field=models.CharField(blank=True, default="", max_length=64),
                ),
            ],
            database_operations=[],
        ),
    ]
