"""Business analytics. Revenue is computed exclusively from recorded payments
(status = paid); bookings by themselves are never counted as revenue."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db.models import Count, DecimalField, Min, Q, Sum, Value
from django.db.models.functions import Coalesce, TruncDay, TruncMonth, TruncWeek
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.booking.models import Appointment, Customer, Payment
from apps.booking.serializers import AppointmentSerializer
from apps.core.permissions import has_perm
from apps.core.tenancy import resolve_admin_context
from apps.core.viewsets import TenantContextMixin

MONEY = DecimalField(max_digits=14, decimal_places=2)
ZERO = Value(Decimal("0"), output_field=MONEY)
ACTIVE = [Appointment.Status.PENDING, Appointment.Status.CONFIRMED, Appointment.Status.COMPLETED]


def _money(value) -> str:
    return str((value or Decimal("0")).quantize(Decimal("0.01")))


class TenantTimeMixin:
    def setup_tenant(self, request):
        ctx = resolve_admin_context(request)
        self.salon_tenant = ctx.tenant
        self.tz = ZoneInfo(self.salon_tenant.settings.timezone)
        self.now = timezone.now()
        self.today = self.now.astimezone(self.tz).date()

    def day_start(self, d: date) -> datetime:
        return datetime.combine(d, time.min, tzinfo=self.tz)

    def revenue(self, start: datetime, end: datetime) -> Decimal:
        return Payment.objects.filter(tenant=self.salon_tenant, status=Payment.Status.PAID, paid_at__gte=start,
                                      paid_at__lt=end).aggregate(v=Coalesce(Sum("amount"), ZERO))["v"]


class DashboardView(TenantTimeMixin, TenantContextMixin, APIView):
    required_permissions = {"*": "dashboard.view"}

    def get(self, request):
        self.setup_tenant(request)
        t = self.salon_tenant
        today_start = self.day_start(self.today)
        tomorrow = today_start + timedelta(days=1)
        week_start = self.day_start(self.today - timedelta(days=self.today.weekday()))
        month_start = self.day_start(self.today.replace(day=1))
        next_month_start = self.day_start((self.today.replace(day=28) + timedelta(days=4)).replace(day=1))
        thirty_days_ago = today_start - timedelta(days=30)

        appts = Appointment.objects.filter(tenant=t)
        counts = appts.aggregate(
            total=Count("id"),
            today=Count("id", filter=Q(start_at__gte=today_start, start_at__lt=tomorrow, status__in=ACTIVE)),
            upcoming=Count("id", filter=Q(start_at__gte=self.now, status__in=["pending", "confirmed"])),
            pending=Count("id", filter=Q(start_at__gte=self.now, status="pending")),
            completed=Count("id", filter=Q(status="completed")),
            cancelled=Count("id", filter=Q(status="cancelled")),
            no_show=Count("id", filter=Q(status="no_show")),
            month=Count("id", filter=Q(start_at__gte=month_start, start_at__lt=next_month_start)),
        )
        customers_total = Customer.objects.filter(tenant=t).count()
        customers_new_month = Customer.objects.filter(tenant=t, created_at__gte=month_start).count()

        today_list = (appts.filter(start_at__gte=today_start, start_at__lt=tomorrow)
                      .exclude(status="cancelled").select_related("customer", "employee", "service")
                      .prefetch_related("payments").order_by("start_at"))
        recent = (appts.select_related("customer", "employee", "service").prefetch_related("payments")
                  .order_by("-created_at")[:8])

        popular = list(
            appts.filter(start_at__gte=thirty_days_ago, status__in=ACTIVE)
            .values("service_id", "service__name").annotate(count=Count("id")).order_by("-count")[:5]
        )
        top_staff = list(
            appts.filter(start_at__gte=thirty_days_ago, status__in=ACTIVE)
            .values("employee_id", "employee__name", "employee__color").annotate(count=Count("id")).order_by("-count")[:5]
        )

        data = {
            "timezone": str(self.tz),
            "today": self.today.isoformat(),
            "counts": {**counts, "customers": customers_total, "new_customers_month": customers_new_month},
            "today_appointments": AppointmentSerializer(today_list, many=True).data,
            "recent_bookings": AppointmentSerializer(recent, many=True).data,
            "popular_services": [{"id": p["service_id"], "name": p["service__name"], "count": p["count"]} for p in popular],
            "top_specialists": [{"id": s["employee_id"], "name": s["employee__name"], "color": s["employee__color"],
                                 "count": s["count"]} for s in top_staff],
            "currency": t.settings.currency,
            "revenue": None,
        }
        if has_perm(request, "analytics.view"):
            last_week_start = week_start - timedelta(days=7)
            prev_month_start = self.day_start((self.today.replace(day=1) - timedelta(days=1)).replace(day=1))
            days_into_month = (today_start - month_start).days + 1
            data["revenue"] = {
                "today": _money(self.revenue(today_start, tomorrow)),
                "week": _money(self.revenue(week_start, tomorrow)),
                "month": _money(self.revenue(month_start, tomorrow)),
                "previous_week_same_period": _money(self.revenue(last_week_start, last_week_start + (tomorrow - week_start))),
                "previous_month_same_period": _money(self.revenue(prev_month_start, prev_month_start + timedelta(days=days_into_month))),
                "last_14_days": self._daily_series(today_start - timedelta(days=13), tomorrow),
            }
        return Response(data)

    def _daily_series(self, start, end):
        rows = (Payment.objects.filter(tenant=self.salon_tenant, status=Payment.Status.PAID, paid_at__gte=start, paid_at__lt=end)
                .annotate(d=TruncDay("paid_at", tzinfo=self.tz)).values("d").annotate(v=Sum("amount")))
        by_day = {r["d"].date(): r["v"] for r in rows}
        out = []
        day = start.astimezone(self.tz).date()
        while self.day_start(day) < end:
            out.append({"date": day.isoformat(), "revenue": _money(by_day.get(day))})
            day += timedelta(days=1)
        return out


class AnalyticsView(TenantTimeMixin, TenantContextMixin, APIView):
    required_permissions = {"*": "analytics.view"}

    def get(self, request):
        self.setup_tenant(request)
        params = request.query_params
        end_day = parse_date(params.get("end") or "") or self.today
        start_day = parse_date(params.get("start") or "") or (end_day - timedelta(days=29))
        if start_day > end_day:
            raise serializers.ValidationError({"start": ["Start date must be before end date."]})
        if (end_day - start_day).days > 366 * 3:
            raise serializers.ValidationError({"start": ["Choose a range of at most three years."]})
        start = self.day_start(start_day)
        end = self.day_start(end_day + timedelta(days=1))
        length = end - start
        prev_start, prev_end = start - length, start

        span = (end_day - start_day).days + 1
        granularity = params.get("granularity") or ("day" if span <= 62 else "week" if span <= 370 else "month")
        trunc = {"day": TruncDay, "week": TruncWeek, "month": TruncMonth}.get(granularity, TruncDay)

        t = self.salon_tenant
        paid = Payment.objects.filter(tenant=t, status=Payment.Status.PAID, paid_at__gte=start, paid_at__lt=end)
        appts = Appointment.objects.filter(tenant=t, start_at__gte=start, start_at__lt=end)

        revenue_rows = (paid.annotate(p=trunc("paid_at", tzinfo=self.tz)).values("p")
                        .annotate(revenue=Sum("amount"), count=Count("id")).order_by("p"))
        revenue_map = {r["p"].date(): r for r in revenue_rows}
        appt_rows = (appts.annotate(p=trunc("start_at", tzinfo=self.tz)).values("p", "status")
                     .annotate(count=Count("id")).order_by("p"))
        appt_map: dict = {}
        for r in appt_rows:
            appt_map.setdefault(r["p"].date(), {})[r["status"]] = r["count"]

        series = []
        for period in self._periods(start_day, end_day, granularity):
            rev = revenue_map.get(period)
            statuses = appt_map.get(period, {})
            series.append({
                "period": period.isoformat(),
                "revenue": _money(rev["revenue"] if rev else 0),
                "payments": rev["count"] if rev else 0,
                "appointments": sum(statuses.values()),
                "completed": statuses.get("completed", 0),
                "cancelled": statuses.get("cancelled", 0),
                "no_show": statuses.get("no_show", 0),
            })

        by_service = list(paid.values("appointment__service_id", "appointment__service__name")
                          .annotate(revenue=Sum("amount"), count=Count("id")).order_by("-revenue")[:12])
        by_specialist = list(paid.values("appointment__employee_id", "appointment__employee__name",
                                         "appointment__employee__color")
                             .annotate(revenue=Sum("amount"), count=Count("id")).order_by("-revenue")[:12])
        popular = list(appts.filter(status__in=ACTIVE).values("service_id", "service__name")
                       .annotate(count=Count("id")).order_by("-count")[:10])
        status_counts = dict(appts.values_list("status").annotate(c=Count("id")).values_list("status", "c"))
        total_appts = sum(status_counts.values())

        # New vs returning customers among those with (non-cancelled) visits in range.
        in_range_customers = set(appts.filter(status__in=ACTIVE).values_list("customer_id", flat=True))
        first_visits = dict(
            Appointment.objects.filter(tenant=t, customer_id__in=in_range_customers, status__in=ACTIVE)
            .values("customer_id").annotate(first=Min("start_at")).values_list("customer_id", "first")
        )
        new_customers = sum(1 for cid in in_range_customers if first_visits.get(cid) and first_visits[cid] >= start)
        returning = len(in_range_customers) - new_customers

        prev_customers = set(Appointment.objects.filter(tenant=t, status=Appointment.Status.COMPLETED,
                                                        start_at__gte=prev_start, start_at__lt=prev_end)
                             .values_list("customer_id", flat=True))
        retained = len(prev_customers & in_range_customers)

        revenue_total = paid.aggregate(v=Coalesce(Sum("amount"), ZERO))["v"]
        payments_count = paid.count()
        prev_revenue = self.revenue(prev_start, prev_end)
        prev_appts = Appointment.objects.filter(tenant=t, start_at__gte=prev_start, start_at__lt=prev_end).count()
        refunds = Payment.objects.filter(tenant=t, status=Payment.Status.REFUNDED, paid_at__gte=start,
                                         paid_at__lt=end).aggregate(v=Coalesce(Sum("amount"), ZERO))["v"]
        completed_unpaid = (appts.filter(status=Appointment.Status.COMPLETED)
                            .annotate(paid_n=Count("payments", filter=Q(payments__status="paid")))
                            .filter(paid_n=0).count())

        return Response({
            "range": {"start": start_day.isoformat(), "end": end_day.isoformat(), "granularity": granularity},
            "currency": t.settings.currency,
            "totals": {
                "revenue": _money(revenue_total),
                "previous_revenue": _money(prev_revenue),
                "payments": payments_count,
                "average_ticket": _money(revenue_total / payments_count if payments_count else 0),
                "refunds": _money(refunds),
                "appointments": total_appts,
                "previous_appointments": prev_appts,
                "completed": status_counts.get("completed", 0),
                "cancelled": status_counts.get("cancelled", 0),
                "no_show": status_counts.get("no_show", 0),
                "pending": status_counts.get("pending", 0),
                "confirmed": status_counts.get("confirmed", 0),
                "cancellation_rate": round(status_counts.get("cancelled", 0) / total_appts * 100, 1) if total_appts else 0,
                "no_show_rate": round(status_counts.get("no_show", 0) / total_appts * 100, 1) if total_appts else 0,
                "unique_customers": len(in_range_customers),
                "new_customers": new_customers,
                "returning_customers": returning,
                "retention_rate": round(retained / len(prev_customers) * 100, 1) if prev_customers else None,
                "retained_customers": retained,
                "previous_period_customers": len(prev_customers),
                "completed_without_payment": completed_unpaid,
            },
            "series": series,
            "revenue_by_service": [
                {"id": r["appointment__service_id"], "name": r["appointment__service__name"],
                 "revenue": _money(r["revenue"]), "count": r["count"]} for r in by_service
            ],
            "revenue_by_specialist": [
                {"id": r["appointment__employee_id"], "name": r["appointment__employee__name"],
                 "color": r["appointment__employee__color"], "revenue": _money(r["revenue"]), "count": r["count"]}
                for r in by_specialist
            ],
            "popular_services": [{"id": p["service_id"], "name": p["service__name"], "count": p["count"]} for p in popular],
        })

    def _periods(self, start_day: date, end_day: date, granularity: str) -> list[date]:
        periods = []
        if granularity == "day":
            d = start_day
            while d <= end_day:
                periods.append(d)
                d += timedelta(days=1)
        elif granularity == "week":
            d = start_day - timedelta(days=start_day.weekday())
            while d <= end_day:
                periods.append(d)
                d += timedelta(days=7)
        else:
            d = start_day.replace(day=1)
            while d <= end_day:
                periods.append(d)
                d = (d.replace(day=28) + timedelta(days=4)).replace(day=1)
        return periods
