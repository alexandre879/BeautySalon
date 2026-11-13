from django.conf import settings
from django.contrib import admin
import re

from django.urls import include, path, re_path
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter

from apps.accounts import views as accounts
from apps.analytics import views as analytics
from apps.booking import public_api as booking_public
from apps.booking import views as booking
from apps.catalog import views as catalog
from apps.cms import public_api as cms_public
from apps.cms import views as cms
from apps.core import views as core
from apps.notifications import views as notifications
from apps.platform_admin import views as platform
from apps.staff import views as staff
from apps.tenants import views as tenants

# Every API route accepts an optional trailing slash so it works identically
# behind proxies that normalise slashes (the Next.js rewrite drops them).
admin_router = DefaultRouter()
admin_router.trailing_slash = "/?"
admin_router.register("media", cms.MediaAssetViewSet, basename="media")
admin_router.register("sections", cms.WebsiteSectionViewSet, basename="sections")
admin_router.register("gallery-categories", cms.GalleryCategoryViewSet, basename="gallery-categories")
admin_router.register("gallery", cms.GalleryImageViewSet, basename="gallery")
admin_router.register("testimonials", cms.TestimonialViewSet, basename="testimonials")
admin_router.register("faq", cms.FAQItemViewSet, basename="faq")
admin_router.register("navigation", cms.NavigationItemViewSet, basename="navigation")
admin_router.register("banners", cms.PromoBannerViewSet, basename="banners")
admin_router.register("seo", cms.PageSEOViewSet, basename="seo")
admin_router.register("service-categories", catalog.ServiceCategoryViewSet, basename="service-categories")
admin_router.register("services", catalog.ServiceViewSet, basename="services")
admin_router.register("offers", catalog.OfferViewSet, basename="offers")
admin_router.register("employees", staff.EmployeeViewSet, basename="employees")
admin_router.register("time-off", staff.TimeOffViewSet, basename="time-off")
admin_router.register("holidays", tenants.HolidayViewSet, basename="holidays")
admin_router.register("customers", booking.CustomerViewSet, basename="customers")
admin_router.register("appointments", booking.AppointmentViewSet, basename="appointments")
admin_router.register("payments", booking.PaymentViewSet, basename="payments")
admin_router.register("team", accounts.TeamViewSet, basename="team")
admin_router.register("notification-log", notifications.NotificationLogViewSet, basename="notification-log")
admin_router.register("audit-log", core.AuditLogViewSet, basename="audit-log")

platform_router = DefaultRouter()
platform_router.trailing_slash = "/?"
platform_router.register("tenants", platform.TenantViewSet, basename="platform-tenants")
platform_router.register("plans", platform.PlanViewSet, basename="platform-plans")

def opt(route: str, view):
    """path() equivalent whose trailing slash is optional."""
    regex = route.rstrip("/")
    regex = re.sub(r"<slug:(\w+)>", r"(?P<\1>[-a-zA-Z0-9_]+)", regex)
    regex = re.sub(r"<str:(\w+)>", r"(?P<\1>[^/]+)", regex)
    return re_path(rf"^{regex}/?$", view)


auth_patterns = [
    opt("login/", accounts.LoginView.as_view()),
    opt("refresh/", accounts.RefreshView.as_view()),
    opt("logout/", accounts.LogoutView.as_view()),
    opt("me/", accounts.MeView.as_view()),
    opt("change-password/", accounts.ChangePasswordView.as_view()),
    opt("password-reset/", accounts.PasswordResetRequestView.as_view()),
    opt("password-reset/confirm/", accounts.PasswordResetConfirmView.as_view()),
]

admin_patterns = [
    opt("settings/", tenants.SalonSettingsView.as_view()),
    opt("business-hours/", tenants.BusinessHoursView.as_view()),
    opt("domains/", tenants.DomainListView.as_view()),
    opt("availability/", booking.AdminAvailabilityView.as_view()),
    opt("dashboard/", analytics.DashboardView.as_view()),
    opt("analytics/", analytics.AnalyticsView.as_view()),
    opt("notification-settings/", notifications.NotificationSettingsView.as_view()),
    opt("notification-settings/clear-secret/", notifications.ClearSecretView.as_view()),
    opt("notification-settings/test/", notifications.TestNotificationView.as_view()),
    path("", include(admin_router.urls)),
]

public_patterns = [
    opt("site/", cms_public.SiteView.as_view()),
    opt("home/", cms_public.HomeView.as_view()),
    opt("services/", cms_public.ServicesView.as_view()),
    opt("services/<slug:slug>/", cms_public.ServiceDetailView.as_view()),
    opt("specialists/", cms_public.SpecialistsView.as_view()),
    opt("specialists/<slug:slug>/", cms_public.SpecialistDetailView.as_view()),
    opt("gallery/", cms_public.GalleryView.as_view()),
    opt("offers/", cms_public.OffersView.as_view()),
    opt("faq/", cms_public.FAQView.as_view()),
    opt("sitemap/", cms_public.SitemapView.as_view()),
    opt("availability/dates/", booking_public.AvailableDatesView.as_view()),
    opt("availability/slots/", booking_public.SlotsView.as_view()),
    opt("availability/next/", booking_public.NextAvailableView.as_view()),
    opt("bookings/", booking_public.BookingCreateView.as_view()),
    opt("bookings/<str:token>/", booking_public.ManageBookingView.as_view()),
    opt("bookings/<str:token>/cancel/", booking_public.CancelBookingView.as_view()),
]

platform_patterns = [
    opt("stats/", platform.PlatformStatsView.as_view()),
    path("", include(platform_router.urls)),
]

urlpatterns = [
    re_path(r"^api/health/?$", core.health),
    re_path(r"^api/tls-check/?$", core.tls_check),
    path("api/auth/", include(auth_patterns)),
    path("api/admin/", include(admin_patterns)),
    path("api/public/", include(public_patterns)),
    path("api/platform/", include(platform_patterns)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema")),
    path("django-admin/", admin.site.urls),
]

if settings.SERVE_MEDIA:
    urlpatterns += [path("media/<path:path>", serve, {"document_root": settings.MEDIA_ROOT})]
