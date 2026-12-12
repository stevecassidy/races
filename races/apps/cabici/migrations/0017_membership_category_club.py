from django.db import migrations, models


class Migration(migrations.Migration):
    """Add 'Club' as a membership category. Club members are eligible to race
    in club races, as are 'race' members. This only changes choices, not the
    database schema."""

    dependencies = [
        ('cabici', '0016_club_auscycling_client_id_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='membership',
            name='category',
            field=models.CharField(choices=[('Ride', 'ride'), ('Club', 'club'), ('Race', 'race'), ('Non-riding', 'non-riding')], max_length=10),
        ),
    ]
