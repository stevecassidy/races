"""allauth adapter: auth links resolve into the ``apps/manage`` SPA routes.

The backend is API-only, so allauth's own ``/accounts/`` template views are
not the destination for password reset or email confirmation — the emails
must link into the SPA, which owns ``/reset-password/...`` and
``/confirm-email/...`` (see ``FRONTEND_*_PATH`` settings).
"""

from allauth.account.adapter import DefaultAccountAdapter
from allauth.account.models import EmailConfirmation
from allauth.utils import build_absolute_uri
from django.conf import settings
from django.http import HttpRequest


def frontend_url(request: HttpRequest | None, path: str) -> str:
    """Absolute SPA URL for ``path``.

    Uses ``FRONTEND_BASE_URL`` when configured (production), otherwise the
    request's own host (same-origin deployment).
    """
    base = settings.FRONTEND_BASE_URL
    if not base and request is not None:
        base = build_absolute_uri(request, "/").rstrip("/")
    return f"{base}{path}"


class AccountAdapter(DefaultAccountAdapter):
    def get_reset_password_from_key_url(self, key: str) -> str:
        path = settings.FRONTEND_PASSWORD_RESET_KEY_PATH.format(key=key)
        return frontend_url(self.request, path)

    def get_email_confirmation_url(self, request: HttpRequest, emailconfirmation: EmailConfirmation) -> str:
        path = settings.FRONTEND_EMAIL_CONFIRM_PATH.format(key=emailconfirmation.key)
        return frontend_url(request, path)
