"""Platform (super-administrator) API: salons, domains, plans and platform statistics."""

from datetime import timedelta

from django.contrib.auth.password_validation import validate_password
from django.db.models import Count, DecimalField, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Membership, User
from apps.booking.models import Appointment, Customer, Payment
from apps.core.audit import log_action
from apps.core.permissions import IsSuperAdmin
from apps.staff.models import Employee
from apps.tenants.models import Domain, Plan, Tenant
from apps.tenants.provisioning import create_tenant
from apps.tenants.serializers import DomainSerializer

def _count_for(model):
    sub = model.objects.filter(tenant=OuterRef("pk")).values("tenant").annotate(c=Count("id")).values("c")[:1]
    return Coalesce(Subquery(sub, output_field=IntegerField()), 0)


RESERVED_SLUGS = {"www", "api", "admin", "app", "platform", "mail", "static", "media", "dashboard", "help", "support"}


class PlanSerializer(serializers.ModelSerializer):
    tenants_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Plan
        fields = ["id", "code", "name", "monthly_price", "currency", "max_employees", "max_staff_accounts",
                  "allow_custom_domain", "is_active", "sort_order", "tenants_count"]


class TenantSerializer(serializers.ModelSerializer):
    plan_name = serializers.CharField(source="plan.name", default=None, read_only=True)
    domains = DomainSerializer(many=True, read_only=True)
    owners = serializers.SerializerMethodField()
    stats = serializers.SerializerMethodField()
    public_url = serializers.SerializerMethodField()

    class Meta:
        model = Tenant
        fields = ["id", "name", "slug", "status", "is_demo", "plan", "plan_name", "subscription_status",
                  "trial_ends_at", "current_period_end", "contact_email", "internal_notes", "domains", "owners",
                  "stats", "public_url", "created_at"]
        read_only_fields = ["slug", "is_demo", "created_at"]

    def get_owners(self, obj):
        return [{"email": m.user.email, "name": m.user.full_name} for m in obj.memberships.all()
                if m.role == Membership.Role.OWNER]

    def get_stats(self, obj):
        return {"appointments": getattr(obj, "appointments_count", None), "customers": getattr(obj, "customers_count", None),
                "employees": getattr(obj, "employees_count", None)}

    def get_public_url(self, obj):
        return obj.public_base_url()


class TenantCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    slug = serializers.SlugField(max_length=63, required=False, allow_blank=True)
    owner_email = serializers.EmailField()
    owner_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    owner_password = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    plan = serializers.PrimaryKeyRelatedField(queryset=Plan.objects.all(), required=False, allow_null=True)
    default_language = serializers.ChoiceField(choices=["ka", "en", "ru"], default="ka")
    timezone = serializers.CharField(default="Asia/Tbilisi")
    currency = serializers.CharField(default="GEL", max_length=3)
    domain = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        slug = slugify(attrs.get("slug") or attrs["name"])[:63].strip("-")
        if not slug or slug in RESERVED_SLUGS:
            raise serializers.ValidationError({"slug": ["Choose a different address name."]})
        if Tenant.objects.filter(slug=slug).exists():
            raise serializers.ValidationError({"slug": ["This address is already taken."]})
        attrs["slug"] = slug
        email = attrs["owner_email"].lower()
        attrs["owner_email"] = email
        if not User.objects.filter(email=email).exists():
            if not attrs.get("owner_password"):
                raise serializers.ValidationError({"owner_password": ["Set an initial password for the owner."]})
            validate_password(attrs["owner_password"])
        if attrs.get("domain"):
            attrs["domain"] = DomainSerializer().validate_domain(attrs["domain"])
        return attrs


class TenantViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin,
                    mixins.CreateModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated, IsSuperAdmin]
    serializer_class = TenantSerializer

    def get_queryset(self):
        qs = (Tenant.objects.select_related("plan").prefetch_related("domains", "memberships__user")
              .annotate(appointments_count=_count_for(Appointment), customers_count=_count_for(Customer),
                        employees_count=_count_for(Employee)))
        params = self.request.query_params
        if params.get("search"):
            s = params["search"]
            qs = qs.filter(Q(name__icontains=s) | Q(slug__icontains=s) | Q(contact_email__icontains=s))
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        return qs.order_by("-created_at")

    def create(self, request, *args, **kwargs):
        ser = TenantCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        tenant = create_tenant(
            name=d["name"], slug=d["slug"], owner_email=d["owner_email"], owner_password=d.get("owner_password"),
            owner_name=d.get("owner_name", ""), plan=d.get("plan"), default_language=d["default_language"],
            timezone=d["timezone"], currency=d["currency"].upper(), domains=[d["domain"]] if d.get("domain") else None,
        )
        log_action(request, "create", tenant, tenant=tenant, summary=f"Salon created: {tenant.name}")
        return Response(TenantSerializer(self.get_queryset().get(pk=tenant.pk)).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        before = serializer.instance.status
        tenant = serializer.save()
        log_action(self.request, "update", tenant, tenant=tenant, summary=f"Salon updated ({before} → {tenant.status})")

    @action(detail=True, methods=["post"])
    def suspend(self, request, pk=None):
        tenant = self.get_object()
        tenant.status = Tenant.Status.SUSPENDED
        tenant.save(update_fields=["status", "updated_at"])
        log_action(request, "status", tenant, tenant=tenant, summary="Salon suspended")
        return Response(TenantSerializer(self.get_queryset().get(pk=tenant.pk)).data)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        tenant = self.get_object()
        tenant.status = Tenant.Status.ACTIVE
        tenant.save(update_fields=["status", "updated_at"])
        log_action(request, "status", tenant, tenant=tenant, summary="Salon activated")
        return Response(TenantSerializer(self.get_queryset().get(pk=tenant.pk)).data)

    @action(detail=True, methods=["get", "post"])
    def domains(self, request, pk=None):
        tenant = self.get_object()
        if request.method == "POST":
            ser = DomainSerializer(data=request.data)
            ser.is_valid(raise_exception=True)
            if ser.validated_data.get("is_primary"):
                Domain.objects.filter(tenant=tenant, is_primary=True).update(is_primary=False)
            domain = ser.save(tenant=tenant, is_verified=True)
            log_action(request, "create", domain, tenant=tenant, summary=f"Domain added: {domain.domain}")
        return Response(DomainSerializer(Domain.objects.filter(tenant=tenant), many=True).data)

    @action(detail=True, methods=["delete"], url_path=r"domains/(?P<domain_id>\d+)")
    def remove_domain(self, request, pk=None, domain_id=None):
        tenant = self.get_object()
        domain = Domain.objects.filter(tenant=tenant, pk=domain_id).first()
        if domain:
            log_action(request, "delete", domain, tenant=tenant, summary=f"Domain removed: {domain.domain}")
            domain.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlanViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated, IsSuperAdmin]
    serializer_class = PlanSerializer
    pagination_class = None

    def get_queryset(self):
        return Plan.objects.annotate(tenants_count=Count("tenants"))


class PlatformStatsView(APIView):
    permission_classes = [IsAuthenticated, IsSuperAdmin]

    def get(self, request):
        now = timezone.now()
        month_ago = now - timedelta(days=30)
        tenants = Tenant.objects.aggregate(
            total=Count("id"), active=Count("id", filter=Q(status="active")), trial=Count("id", filter=Q(status="trial")),
            suspended=Count("id", filter=Q(status="suspended")), demo=Count("id", filter=Q(is_demo=True)),
            new_30d=Count("id", filter=Q(created_at__gte=month_ago)),
        )
        real = Q(tenant__is_demo=False)
        mrr = Tenant.objects.filter(is_demo=False, status="active", subscription_status="active").aggregate(
            v=Coalesce(Sum("plan__monthly_price"), Value(0, output_field=DecimalField(max_digits=12, decimal_places=2))))["v"]
        return Response({
            "tenants": tenants,
            "appointments_30d": Appointment.objects.filter(real, created_at__gte=month_ago).count(),
            "appointments_total": Appointment.objects.filter(real).count(),
            "customers_total": Customer.objects.filter(real).count(),
            "payments_volume_30d": str(Payment.objects.filter(real, status="paid", paid_at__gte=month_ago)
                                       .aggregate(v=Coalesce(Sum("amount"), Value(0, output_field=DecimalField(
                                           max_digits=14, decimal_places=2))))["v"]),
            "estimated_mrr": str(mrr),
            "users_total": User.objects.count(),
        })
