import datetime

from django.db import migrations, models


def backfill_year_of_birth(apps, schema_editor):
    """Copy the year from the existing dob into the new year_of_birth field.

    On this branch 0022_structures_and_sentinels has already rewritten dob so
    that NULL means "unknown" (the old 1970-01-01 sentinel is gone), so riders
    with a NULL dob get no year_of_birth.
    """
    Rider = apps.get_model("cabici", "Rider")
    for rider in Rider.objects.exclude(dob=None):
        if rider.dob and rider.dob != datetime.date(1970, 1, 1):
            rider.year_of_birth = rider.dob.year
            rider.save(update_fields=["year_of_birth"])


class Migration(migrations.Migration):

    dependencies = [
        ("cabici", "0022_structures_and_sentinels"),
    ]

    operations = [
        migrations.AddField(
            model_name="rider",
            name="year_of_birth",
            field=models.PositiveIntegerField(blank=True, null=True, verbose_name="Year of Birth"),
        ),
        migrations.RunPython(backfill_year_of_birth, migrations.RunPython.noop),
    ]
