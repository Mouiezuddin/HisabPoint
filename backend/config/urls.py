# pyrefly: ignore [missing-import]
from django.contrib import admin
# pyrefly: ignore [missing-import]
from django.urls import path, include
# pyrefly: ignore [missing-import]
from django.conf import settings
# pyrefly: ignore [missing-import]
from django.conf.urls.static import static

# pyrefly: ignore [missing-import]
from django.http import HttpRequest, HttpResponse

# pyrefly: ignore [missing-import]
from common.views import api_root_view, health_check_view


def sentry_debug_error(request: HttpRequest) -> HttpResponse:
    """Debug view to verify Sentry error monitoring."""
    raise ZeroDivisionError("Sentry test error: intentional division by zero")


urlpatterns = [
    path("", api_root_view, name="api-root"),
    path("api/health/", health_check_view, name="health-check"),
    path("health/", health_check_view, name="health-check-short"),
    path("admin/", admin.site.urls),
    # Standard endpoints with /api/ prefix
    path("api/auth/", include("accounts.urls")),
    path("api/business/", include("businesses.urls")),
    path("api/customers/", include("customers.urls")),
    path("api/transactions/", include("ledger.urls")),
    path("api/dashboard/", include("reports.urls")),
    path("api/invoices/", include("billing.urls")),
    path("api/suppliers/", include("suppliers.urls")),
    path("api/notifications/", include("notifications.urls")),
    # Direct fallback endpoints without /api/ prefix
    path("auth/", include("accounts.urls")),
    path("business/", include("businesses.urls")),
    path("customers/", include("customers.urls")),
    path("transactions/", include("ledger.urls")),
    path("dashboard/", include("reports.urls")),
    path("invoices/", include("billing.urls")),
    path("suppliers/", include("suppliers.urls")),
    path("notifications/", include("notifications.urls")),
]


if settings.DEBUG:
    # Restrict debug error route to development environments (HP-SEC-07)
    urlpatterns.insert(0, path("sentry-debug/", sentry_debug_error, name="sentry-debug"))
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
