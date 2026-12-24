"""Drop the django.contrib.flatpages tables.

The flatpages app was removed from INSTALLED_APPS (the backend is API-only;
the one remaining flatpage was the old home page, which is not ported).
Removing an app does not drop its tables, so do it here. ``IF EXISTS`` keeps
this safe on databases where flatpages was never migrated. Not reversible
in data terms; the reverse is a no-op.
"""

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("cabici", "0025_content_pages_posts"),
    ]

    operations = [
        migrations.RunSQL(
            sql=[
                "DROP TABLE IF EXISTS django_flatpage_sites",
                "DROP TABLE IF EXISTS django_flatpage",
            ],
            reverse_sql=migrations.RunSQL.noop,
        ),
    ]
