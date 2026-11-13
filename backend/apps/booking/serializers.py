from django.utils import timezone
from rest_framework import serializers

from apps.catalog.models import Service
from apps.core.serializers import TenantModelSerializer, TenantScopedPrimaryKeyRelatedField
from apps.staff.models import Employee

from .models import Appointment, Customer, Payment, phone_key


class CustomerSerializer(TenantModelSerializer):
    total_appointments = serializers.IntegerField(read_only=True, required=False)
    completed_appointments = serializers.IntegerField(read_only=True, required=False)
    last_visit = serializers.DateTimeField(read_only=True, required=False)
    next_visit = serializers.DateTimeField(read_only=True, required=False)
    total_spent = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True, required=False)

    class Meta:
        model = Customer
        fields = ["id", "full_name", "phone", "email", "preferred_language", "notes", "marketing_consent",
                  "total_appointments", "completed_appointments", "last_visit", "next_visit", "total_spent",
                  "created_at"]
        read_only_fields = ["created_at"]

    def validate_full_name(self, value):
        value = value.strip()
        if len(value) < 2:
            raise serializers.ValidationError("Enter the customer's name.")
        return value

    def validate_phone(self, value):
        key = phone_key(value)
        if len(key) < 6:
            raise serializers.ValidationError("Enter a valid phone number.")
        qs = Customer.objects.filter(tenant=self.context["tenant"], phone_key=key)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A customer with this phone number already exists.")
        return value


class CustomerBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "full_name", "phone", "email"]


class PaymentSerializer(TenantModelSerializer):
    appointment = TenantScopedPrimaryKeyRelatedField(model=Appointment, required=False, allow_null=True)
    customer = TenantScopedPrimaryKeyRelatedField(model=Customer, required=False, allow_null=True)
    recorded_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = ["id", "appointment", "customer", "amount", "tip_amount", "currency", "method", "status", "paid_at",
                  "provider", "provider_reference", "note", "recorded_by_name", "created_at"]
        read_only_fields = ["provider", "created_at"]
        extra_kwargs = {"paid_at": {"required": False}, "currency": {"required": False}}

    def get_recorded_by_name(self, obj):
        user = obj.recorded_by
        return (user.full_name or user.email) if user else ""

    def validate(self, attrs):
        appointment = attrs.get("appointment")
        if appointment is not None and not attrs.get("customer"):
            attrs["customer"] = appointment.customer
        if not self.instance:
            attrs.setdefault("paid_at", timezone.now())
            attrs.setdefault("currency", self.context["tenant"].settings.currency)
        if attrs.get("amount") is not None and attrs["amount"] <= 0 and not self.instance:
            raise serializers.ValidationError({"amount": ["Amount must be greater than zero."]})
        return attrs


class AppointmentSerializer(serializers.ModelSerializer):
    customer = CustomerBriefSerializer(read_only=True)
    employee = serializers.SerializerMethodField()
    service = serializers.SerializerMethodField()
    paid_total = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Appointment
        fields = [
            "id", "reference", "status", "source", "start_at", "end_at", "blocked_until", "customer", "employee",
            "service", "original_price", "price", "currency", "offer", "contact_name", "contact_phone",
            "contact_email", "language", "customer_note", "internal_note", "confirmed_at", "cancelled_at",
            "cancelled_by", "cancellation_reason", "completed_at", "paid_total", "created_by_name", "created_at",
            "updated_at",
        ]

    def get_employee(self, obj):
        e = obj.employee
        return {"id": e.pk, "name": e.name, "color": e.color}

    def get_service(self, obj):
        s = obj.service
        return {"id": s.pk, "name": s.name, "duration_minutes": s.duration_minutes}

    def get_paid_total(self, obj):
        total = getattr(obj, "paid_total_value", None)
        if total is None:
            total = sum((p.amount for p in obj.payments.all() if p.status == Payment.Status.PAID), 0)
        return str(total or "0.00")

    def get_created_by_name(self, obj):
        user = obj.created_by
        return (user.full_name or user.email) if user else ""


class NewCustomerSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=32)
    email = serializers.EmailField(required=False, allow_blank=True)


class AppointmentCreateSerializer(serializers.Serializer):
    customer = TenantScopedPrimaryKeyRelatedField(model=Customer, required=False, allow_null=True)
    new_customer = NewCustomerSerializer(required=False)
    service = TenantScopedPrimaryKeyRelatedField(model=Service)
    employee = TenantScopedPrimaryKeyRelatedField(model=Employee, required=False, allow_null=True)
    start_at = serializers.DateTimeField()
    status = serializers.ChoiceField(choices=[Appointment.Status.PENDING, Appointment.Status.CONFIRMED,
                                              Appointment.Status.COMPLETED], required=False)
    source = serializers.ChoiceField(choices=[Appointment.Source.ADMIN, Appointment.Source.PHONE,
                                              Appointment.Source.WALK_IN], default=Appointment.Source.ADMIN)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=0)
    customer_note = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    internal_note = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    override_schedule = serializers.BooleanField(default=False)
    notify_customer = serializers.BooleanField(default=True)
    language = serializers.ChoiceField(choices=["ka", "en", "ru"], required=False)

    def validate(self, attrs):
        if not attrs.get("customer") and not attrs.get("new_customer"):
            raise serializers.ValidationError({"customer": ["Choose an existing customer or enter a new one."]})
        return attrs


class AppointmentUpdateSerializer(serializers.Serializer):
    service = TenantScopedPrimaryKeyRelatedField(model=Service, required=False)
    employee = TenantScopedPrimaryKeyRelatedField(model=Employee, required=False)
    start_at = serializers.DateTimeField(required=False)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, min_value=0)
    customer_note = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    internal_note = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    override_schedule = serializers.BooleanField(default=False)
    notify_customer = serializers.BooleanField(default=True)


class StatusChangeSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Appointment.Status.choices)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=300)
    notify_customer = serializers.BooleanField(default=True)
