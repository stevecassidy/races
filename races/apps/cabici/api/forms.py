"""Forms for the API auth flows.

The stock ``PasswordResetForm`` renders ``registration/password_reset_email.html``,
which reverses the (now unrouted) ``password_reset_confirm`` view and 500s —
the replacement sends a plain-text email whose link is an ``apps/manage`` SPA
route instead.
"""

from django.conf import settings
from django.contrib.auth.forms import PasswordResetForm
from django.core.mail import EmailMessage


class SpaPasswordResetForm(PasswordResetForm):
    """Password reset email whose link points into the apps/manage SPA."""

    def send_mail(
        self,
        subject_template_name,
        email_template_name,
        context,
        from_email,
        to_email,
        html_email_template_name=None,
    ):
        base = settings.FRONTEND_BASE_URL or f'{context["protocol"]}://{context["domain"]}'
        reset_url = base + settings.FRONTEND_PASSWORD_RESET_PATH.format(uid=context["uid"], token=context["token"])
        subject = f'Password reset on {context["site_name"]}'
        body = (
            f"You're receiving this email because you requested a password reset "
            f"for your account at {context['site_name']}.\n\n"
            f"Please open the following link and choose a new password:\n\n"
            f"{reset_url}\n\n"
            f"If you did not request a password reset, you can ignore this email.\n"
        )
        EmailMessage(subject, body, from_email, [to_email]).send()
