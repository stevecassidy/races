import datetime

from django.db import migrations, models


def backfill_year_of_birth(apps, schema_editor):
    """Copy the year from the existing dob into the new year_of_birth field.

    The 1970-01-01 value was the model default for dob and so does not
    represent a real date of birth; riders with that value get no
    year_of_birth.
    """
    Rider = apps.get_model('cabici', 'Rider')
    sentinel = datetime.date(1970, 1, 1)
    for rider in Rider.objects.exclude(dob=sentinel):
        if rider.dob:
            rider.year_of_birth = rider.dob.year
            rider.save(update_fields=['year_of_birth'])


class Migration(migrations.Migration):

    dependencies = [
        ('cabici', '0017_membership_category_club'),
    ]

    operations = [
        migrations.AddField(
            model_name='rider',
            name='year_of_birth',
            field=models.PositiveIntegerField(blank=True, null=True, verbose_name='Year of Birth'),
        ),
        migrations.RunPython(backfill_year_of_birth, migrations.RunPython.noop),
    ]
